/**
 * Static checks for the markup rules in docs/development/accessibility.md.
 * Each test names the standard's section it enforces. A failure message lists
 * file:line so the fix is easy to find.
 */
import { describe, expect, it } from 'vitest'
import { lineOf, lucideImports, openingTags, vueFiles } from './source'

const files = vueFiles()

/** Elements that are not controls: a click handler on one needs a reason. */
const NON_CONTROLS = ['div', 'span', 'li', 'p', 'td', 'tr', 'section', 'article', 'header', 'footer', 'svg', 'g', 'circle', 'rect', 'path', 'img']
// Activation only. Drag and pan gestures (pointerdown on a canvas) are a
// different rule, single-pointer alternatives, checked by hand (WCAG 2.5.7).
const POINTER_EVENTS = /(?:^|\s)(?:@|v-on:)(?:click|dblclick)\b/

/**
 * A click handler on a non-control is allowed when the element is a pointer
 * shortcut with a keyboard path elsewhere: it's hidden from assistive tech
 * (aria-hidden="true", like the drawer scrim), it carries an ARIA widget role
 * whose keyboard handling lives on its owner (a listbox option driven by
 * aria-activedescendant), or the line before it says so with an
 * `a11y-pointer-only:` comment naming the keyboard path.
 */
function clickAllowed(attrs: string, before: string): boolean {
  if (/aria-hidden="true"/.test(attrs)) return true
  if (/\brole="(?:option|button|switch|tab|menuitem|slider)"/.test(attrs)) return true
  const prev = before.slice(Math.max(0, before.lastIndexOf('\n', before.length - 2) - 400))
  return /a11y-pointer-only:/.test(prev)
}

describe('Links and buttons', () => {
  it('puts click handlers only on real controls (WCAG 2.1.1, 4.1.2)', () => {
    const problems: string[] = []
    for (const f of files) {
      for (const tag of NON_CONTROLS) {
        for (const { attrs, index } of openingTags(f.template, tag)) {
          if (!POINTER_EVENTS.test(attrs)) continue
          if (clickAllowed(attrs, f.template.slice(0, index))) continue
          problems.push(`${f.path}:${lineOf(f.source, f.template, index)} <${tag}> has a click handler`)
        }
      }
    }
    expect(problems).toEqual([])
  })

  it('says when a link opens a new tab (standard: "New tabs")', () => {
    const problems: string[] = []
    for (const f of files) {
      for (const tag of ['a', 'NuxtLink']) {
        for (const { attrs, index } of openingTags(f.template, tag)) {
          if (!/target="_blank"/.test(attrs)) continue
          const close = f.template.indexOf(`</${tag}>`, index)
          const body = f.template.slice(index, close === -1 ? undefined : close)
          if (!/opens in a new tab/i.test(body))
            problems.push(`${f.path}:${lineOf(f.source, f.template, index)} new-tab link without "(opens in a new tab)"`)
        }
      }
    }
    expect(problems).toEqual([])
  })
})

describe('Names and images', () => {
  it('hides every Lucide icon or names it (WCAG 1.1.1, 4.1.2)', () => {
    const problems: string[] = []
    for (const f of files) {
      for (const name of lucideImports(f.source)) {
        for (const { attrs, index } of openingTags(f.template, name)) {
          if (!/aria-hidden|aria-label|:aria-label/.test(attrs))
            problems.push(`${f.path}:${lineOf(f.source, f.template, index)} <${name}> needs aria-hidden="true" (or a name)`)
        }
      }
      for (const { attrs, index } of openingTags(f.template, 'component')) {
        if (/:is=/.test(attrs) && !/aria-hidden|aria-label/.test(attrs))
          problems.push(`${f.path}:${lineOf(f.source, f.template, index)} dynamic <component> icon needs aria-hidden="true" (or a name)`)
      }
    }
    expect(problems).toEqual([])
  })

  it('gives every <img> an alt attribute, empty when decorative (WCAG 1.1.1)', () => {
    const problems: string[] = []
    for (const f of files) {
      for (const { attrs, index } of openingTags(f.template, 'img')) {
        if (!/(?:^|\s)(?::alt|alt)=/.test(attrs))
          problems.push(`${f.path}:${lineOf(f.source, f.template, index)} <img> has no alt`)
      }
    }
    expect(problems).toEqual([])
  })

  it('never uses role="application" (standard: "Landmarks")', () => {
    const hits = files.filter(f => /role="application"/.test(f.source)).map(f => f.path)
    expect(hits).toEqual([])
  })
})

describe('Keyboard and focus', () => {
  it('uses no positive tabindex (WCAG 2.4.3)', () => {
    const hits = files.flatMap(f =>
      [...f.template.matchAll(/tabindex="([1-9]\d*)"/g)].map(m => `${f.path}:${lineOf(f.source, f.template, m.index ?? 0)}`))
    expect(hits).toEqual([])
  })

  it('uses outline-hidden, never outline-none (standard: "Focus")', () => {
    // outline-none removes the transparent outline that keeps focus visible
    // in forced-colors mode; outline-hidden keeps it.
    const hits = files.filter(f => /\boutline-none\b/.test(f.source)).map(f => f.path)
    expect(hits).toEqual([])
  })
})

describe('Colour', () => {
  it('never dims muted text with opacity (WCAG 1.4.3)', () => {
    // --muted-foreground sits just above 4.5:1; any alpha drops it below.
    const hits = files.flatMap(f =>
      [...f.template.matchAll(/text-muted-foreground\/\d+/g)].map(m => `${f.path}:${lineOf(f.source, f.template, m.index ?? 0)} ${m[0]}`))
    expect(hits).toEqual([])
  })
})

describe('Pages', () => {
  const pages = files.filter(f => f.path.startsWith('app/pages/'))

  it('finds the pages', () => {
    expect(pages.length).toBeGreaterThan(0)
  })

  it.each(pages.map(p => [p.path, p] as const))('%s sets a document title (WCAG 2.4.2)', (_path, page) => {
    expect(page.source).toMatch(/useHead\(\s*\{[^}]*\btitle\b/)
  })

  it.each(pages.map(p => [p.path, p] as const))('%s renders an h1 (WCAG 1.3.1, 2.4.6)', (_path, page) => {
    // A feature video page's h1 comes from WikiVideoHero, which the wiki page
    // renders in place of its own; both branches are in the file.
    expect(page.template).toMatch(/<h1[\s>]/)
  })
})

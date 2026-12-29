/**
 * Colour-token contrast for all four themes, computed from main.css the way
 * WCAG 2.2 defines it (relative luminance, sRGB). Enforces the pairs listed
 * in docs/development/accessibility.md, "Colour and contrast". If a token
 * change fails here, the standard's table needs the same change.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SRC_ROOT } from './source'

const css = readFileSync(join(SRC_ROOT, 'assets/css/main.css'), 'utf8')

const THEMES = ['light', 'dark', 'dim', 'sepia'] as const
type Theme = typeof THEMES[number]

function tokens(theme: Theme): Record<string, string> {
  // The block whose selector list ends in [data-theme="<theme>"] at a line start.
  const re = new RegExp(String.raw`^(?:[^{}\n]*,\n)?\[data-theme="${theme}"\]\s*\{([^}]*)\}`, 'm')
  const body = css.match(re)?.[1]
  if (!body) throw new Error(`No [data-theme="${theme}"] block in main.css`)
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(m => [m[1], m[2]!.trim()]))
}

type RGB = [number, number, number]

/** "142.1 76.2% 28%" → sRGB 0..1. */
function hsl(value: string): RGB {
  const [h, s, l] = value.split(/\s+/).map(v => Number.parseFloat(v))
  const sat = s! / 100
  const light = l! / 100
  const k = (n: number) => (n + h! / 30) % 12
  const a = sat * Math.min(light, 1 - light)
  const f = (n: number) => light - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))
  return [f(0), f(8), f(4)]
}

function over(top: RGB, alpha: number, base: RGB): RGB {
  return [0, 1, 2].map(i => top[i]! * alpha + base[i]! * (1 - alpha)) as RGB
}

function luminance([r, g, b]: RGB): number {
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

function ratio(a: RGB, b: RGB): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

/** Text pairs: 4.5:1 (WCAG 1.4.3). [foreground token, background token]. */
const TEXT_PAIRS: [string, string][] = [
  ['foreground', 'background'],
  ['card-foreground', 'card'],
  ['popover-foreground', 'popover'],
  ['muted-foreground', 'background'],
  ['muted-foreground', 'card'],
  ['muted-foreground', 'popover'],
  ['muted-foreground', 'muted'],
  ['muted-foreground', 'accent'],
  ['muted-foreground', 'secondary'],
  ['primary', 'background'],
  ['primary', 'card'],
  ['primary-foreground', 'primary'],
  ['secondary-foreground', 'secondary'],
  ['accent-foreground', 'accent'],
  ['destructive-foreground', 'destructive'],
]

/** Non-text pairs: 3:1 (WCAG 1.4.11): the focus ring and text-field borders. */
const UI_PAIRS: [string, string][] = [
  ['ring', 'background'],
  ['ring', 'card'],
  ['ring', 'popover'],
  ['input', 'background'],
  ['input', 'card'],
]

describe.each(THEMES)('%s theme', (theme) => {
  const t = tokens(theme)
  const c = (name: string): RGB => {
    const v = t[name]
    if (!v) throw new Error(`--${name} missing from the ${theme} theme`)
    return hsl(v)
  }

  it.each(TEXT_PAIRS)('--%s on --%s reaches 4.5:1', (fg, bg) => {
    expect(ratio(c(fg), c(bg))).toBeGreaterThanOrEqual(4.5)
  })

  it.each(UI_PAIRS)('--%s against --%s reaches 3:1', (fg, bg) => {
    expect(ratio(c(fg), c(bg))).toBeGreaterThanOrEqual(3)
  })

  it('keeps --primary text readable on its own 10% tint (callouts, panels)', () => {
    for (const base of ['background', 'card']) {
      const tint = over(c('primary'), 0.1, c(base))
      expect(ratio(c('primary'), tint)).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('keeps --muted-foreground readable on --muted tints up to 60%', () => {
    for (const alpha of [0.2, 0.4, 0.6, 1]) {
      const tint = over(c('muted'), alpha, c('card'))
      expect(ratio(c('muted-foreground'), tint)).toBeGreaterThanOrEqual(4.5)
    }
  })
})

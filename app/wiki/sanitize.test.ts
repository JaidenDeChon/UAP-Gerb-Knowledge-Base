import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { MinimarkNode } from './toc'
import { disallowedHtmlTags, isSafeUrl, sanitizeBody, sanitizeNodes, sanitizeProps } from './sanitize'
import { VAULT_DIR } from './vault'

describe('isSafeUrl', () => {
  it.each([
    '/wiki/people/david-grusch',
    '#user-content-fn-1',
    'https://vault.fbi.gov/hottel_guy',
    'http://example.com',
    'mailto:someone@example.com',
    'relative/path',
    '',
  ])('accepts %j', (url) => {
    expect(isSafeUrl(url)).toBe(true)
  })

  it.each([
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    ' javascript:alert(1)',
    'java\tscript:alert(1)',
    'java\nscript:alert(1)',
    '\u0001javascript:alert(1)',
    'vbscript:msgbox(1)',
    'data:text/html,<script>alert(1)</script>',
    'data:image/svg+xml,<svg onload=alert(1)>',
    'file:///etc/passwd',
    '//evil.example',
    '/\\evil.example',
    '\\\\evil.example',
  ])('rejects %j', (url) => {
    expect(isSafeUrl(url)).toBe(false)
  })
})

describe('sanitizeProps', () => {
  it('drops event handlers, style and unsafe URLs, keeps the rest', () => {
    expect(sanitizeProps({
      href: 'javascript:alert(1)',
      onClick: 'alert(1)',
      ':onClick': 'alert(1)',
      style: 'position:fixed;inset:0',
      srcdoc: '<script>alert(1)</script>',
      formAction: 'javascript:alert(1)',
      id: 'chronology',
      title: 'A title',
      ':items': '[{"name":"x"}]',
    })).toEqual({ id: 'chronology', title: 'A title', ':items': '[{"name":"x"}]' })
  })

  it('keeps safe links', () => {
    expect(sanitizeProps({ href: '/wiki/home', rel: ['nofollow'] })).toEqual({ href: '/wiki/home', rel: ['nofollow'] })
  })
})

describe('sanitizeNodes', () => {
  it('removes active and embedding elements with everything inside them', () => {
    const nodes: MinimarkNode[] = [
      ['svg', {}, ['a', {}, ['animate', { attributeName: 'href', values: 'javascript:alert(1)' }], ['text', {}, 'click']]],
      ['form', { action: 'javascript:alert(1)' }, ['button', {}, 'go']],
      ['iframe', { src: 'https://evil.example' }],
      ['style', {}, 'body{display:none}'],
      ['meta', { httpEquiv: ['refresh'], content: '0;url=https://evil.example' }],
      ['link', { rel: ['stylesheet'], href: 'https://evil.example/x.css' }],
      ['embed', { src: 'https://evil.example/x' }],
      ['script', {}, 'alert(1)'],
      ['base', { href: 'https://evil.example/' }],
      ['math', {}, ['mi', {}, 'x']],
      ['p', {}, 'kept'],
    ]
    expect(sanitizeNodes(nodes)).toEqual([['p', {}, 'kept']])
  })

  it('unwraps unknown elements but keeps their text', () => {
    expect(sanitizeNodes([['p', {}, 'a ', ['blink', {}, 'b'], ' c']])).toEqual([['p', {}, 'a ', 'b', ' c']])
  })

  it('keeps the vault\'s own markup and components, cleaning their props', () => {
    const nodes: MinimarkNode[] = [
      ['p', {}, 'E = mc', ['sup', {}, '2'], ['br', {}], ['u', {}, 'under'], ['sub', {}, 'x']],
      ['wiki-panel', { 'title': 'Panel', 'onclick': 'alert(1)', ':items': '[]' }, ['p', {}, 'body']],
      ['div', { style: 'position:fixed' }, 'overlay text'],
      ['img', { src: 'javascript:alert(1)', alt: 'i' }],
    ]
    expect(sanitizeNodes(nodes)).toEqual([
      ['p', {}, 'E = mc', ['sup', {}, '2'], ['br', {}], ['u', {}, 'under'], ['sub', {}, 'x']],
      ['wiki-panel', { 'title': 'Panel', ':items': '[]' }, ['p', {}, 'body']],
      ['div', {}, 'overlay text'],
      ['img', { alt: 'i' }],
    ])
  })

  it('sanitizeBody ignores bodies it does not recognise', () => {
    expect(() => sanitizeBody(undefined)).not.toThrow()
    expect(() => sanitizeBody({ value: 'not a tree' })).not.toThrow()
    const body = { value: [['script', {}, 'x'], ['p', {}, 'y']] as MinimarkNode[] }
    sanitizeBody(body)
    expect(body.value).toEqual([['p', {}, 'y']])
  })
})

describe('disallowedHtmlTags', () => {
  it('reports raw HTML outside the allow-list, ignoring code and autolinks', () => {
    const md = [
      'E = mc<sup>2</sup> and <u>this</u><br>',
      '<svg><animate attributeName="href"/></svg>',
      'See <https://example.com>.',
      '`<script>` in code',
      '```html\n<iframe src="x"></iframe>\n```',
      '::wiki-panel{title="x"}\nbody\n::',
    ].join('\n')
    expect(disallowedHtmlTags(md)).toEqual(['animate', 'svg'])
  })
})

function markdownFiles(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    if (name.startsWith('.') || name === '_templates' || name === 'node_modules') continue
    const path = join(dir, name)
    if (statSync(path).isDirectory()) out.push(...markdownFiles(path))
    else if (name.endsWith('.md')) out.push(path)
  }
  return out
}

describe('the vault', () => {
  it('uses no raw HTML that the site strips (see docs/security/security-standard.md §4)', () => {
    const offenders = markdownFiles(VAULT_DIR)
      .map(file => ({ file: relative(VAULT_DIR, file), tags: disallowedHtmlTags(readFileSync(file, 'utf8')) }))
      .filter(entry => entry.tags.length > 0)
    expect(offenders).toEqual([])
  })
})

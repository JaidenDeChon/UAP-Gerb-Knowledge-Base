/**
 * Strip markup from a parsed note that could run script, load a third-party
 * page, restyle the site or send a reader elsewhere, before it reaches the
 * database or the page payload. See docs/security/security-standard.md §4.
 *
 * Why this exists: notes are written by agents that read YouTube transcripts
 * and web pages, so a note is untrusted input to the site. @nuxtjs/mdc already
 * drops `on*` attributes, `javascript:` links and renders `<script>`/`<base>`
 * as text, but it passes `<svg>` (an `<animate>` that rewrites a link's href to
 * `javascript:`), `<form action="javascript:…">`, `<iframe>`, `<style>`,
 * `<meta http-equiv="refresh">`, `<embed>`, `<link>` and `style=` overlays
 * straight through. The vault itself only ever uses `<sup>`, `<sub>`, `<u>` and
 * `<br>` as raw HTML, so an allow-list costs nothing.
 *
 * Runs in `content:file:afterParse` (nuxt.config), on the minimark body.
 */
import type { MinimarkElement, MinimarkNode } from './toc'

/** Elements Markdown, GFM footnotes and the vault's raw HTML produce. Everything a note may render. */
export const ALLOWED_TAGS: ReadonlySet<string> = new Set([
  'a', 'abbr', 'b', 'blockquote', 'br', 'caption', 'cite', 'code', 'col', 'colgroup',
  'dd', 'del', 'details', 'div', 'dl', 'dt', 'em', 'figcaption', 'figure',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'img', 'ins', 'kbd', 'li', 'mark',
  'ol', 'p', 'pre', 'q', 's', 'section', 'small', 'span', 'strong', 'sub', 'summary',
  'sup', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'time', 'tr', 'u', 'ul',
])

/**
 * Elements removed with everything inside them: they run script, embed another
 * document, change the page outside their box, or take input.
 */
export const DROPPED_TAGS: ReadonlySet<string> = new Set([
  'applet', 'area', 'audio', 'base', 'body', 'button', 'canvas', 'dialog', 'embed',
  'form', 'frame', 'frameset', 'head', 'html', 'iframe', 'input', 'link', 'map',
  'math', 'meta', 'noembed', 'noframes', 'noscript', 'object', 'option', 'param',
  'plaintext', 'portal', 'script', 'select', 'source', 'style', 'svg', 'template',
  'textarea', 'title', 'track', 'video', 'xmp',
])

/** The site's own MDC components (app/components/content) and prose overrides. */
const COMPONENT_PREFIXES = ['wiki-', 'prose-']

/** Attributes no note needs, whatever their value. */
const DROPPED_ATTRIBUTES: ReadonlySet<string> = new Set([
  'style', 'srcdoc', 'formaction', 'action', 'srcset', 'httpequiv', 'http-equiv',
])

/** Attributes whose value the browser treats as a URL. Kept only when `isSafeUrl`. */
const URL_ATTRIBUTES: ReadonlySet<string> = new Set([
  'href', 'src', 'xlinkhref', 'xlink:href', 'poster', 'cite', 'background', 'data',
  'longdesc', 'manifest', 'ping', 'to', 'url', 'source',
])

const SAFE_SCHEMES = new Set(['http', 'https', 'mailto'])

/**
 * True for an in-page anchor, a same-site path, a relative path, or an
 * http(s)/mailto URL. False for every other scheme (javascript:, data:,
 * vbscript:, file:…) and for protocol-relative `//host` links, which would
 * leave the site while looking like an internal path.
 */
export function isSafeUrl(value: string): boolean {
  // Browsers ignore leading C0 controls and spaces, and tabs/newlines anywhere
  // in a scheme ("java\tscript:"), so judge the URL the way they parse it.
  // eslint-disable-next-line no-control-regex
  const url = value.replace(/[\u0000-\u0020\u007F]+/g, '')
  if (url === '') return true
  if (url.startsWith('#')) return true
  if (url.startsWith('//') || url.startsWith('/\\') || url.startsWith('\\')) return false
  if (url.startsWith('/')) return true
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url)
  if (!scheme) return true
  return SAFE_SCHEMES.has(scheme[1]!.toLowerCase())
}

function isComponent(tag: string): boolean {
  return COMPONENT_PREFIXES.some(prefix => tag.startsWith(prefix))
}

function isElement(node: MinimarkNode): node is MinimarkElement {
  return Array.isArray(node) && typeof node[0] === 'string'
}

/** A copy of `props` without event handlers, dropped attributes or unsafe URLs. */
export function sanitizeProps(props: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [name, value] of Object.entries(props)) {
    const key = name.toLowerCase()
    if (key.startsWith('on') || key.startsWith(':on') || DROPPED_ATTRIBUTES.has(key)) continue
    if (URL_ATTRIBUTES.has(key) && typeof value === 'string' && !isSafeUrl(value)) continue
    out[name] = value
  }
  return out
}

/** Sanitize a list of sibling nodes, returning the nodes to keep in their place. */
export function sanitizeNodes(nodes: MinimarkNode[]): MinimarkNode[] {
  const out: MinimarkNode[] = []
  for (const node of nodes) {
    if (!isElement(node)) {
      out.push(node)
      continue
    }
    const [rawTag, props, ...children] = node
    const tag = rawTag.toLowerCase()
    if (DROPPED_TAGS.has(tag)) continue
    const safeChildren = sanitizeNodes(children)
    if (!ALLOWED_TAGS.has(tag) && !isComponent(tag)) {
      // An element the site has no use for (a typo'd tag, an unknown custom
      // element): keep what it says, lose the element.
      out.push(...safeChildren)
      continue
    }
    out.push([rawTag, sanitizeProps(props ?? {}), ...safeChildren])
  }
  return out
}

/** Sanitize a parsed note's body in place. Safe to call on any shape; ignores what it doesn't recognise. */
export function sanitizeBody(body: { value?: unknown } | null | undefined): void {
  if (!body || !Array.isArray(body.value)) return
  body.value = sanitizeNodes(body.value as MinimarkNode[])
}

/**
 * Raw HTML tag names written in Markdown source that are not on the allow-list.
 * Used by the vault test so a note that relies on stripped markup fails CI
 * instead of rendering differently from what its author saw in Obsidian.
 */
export function disallowedHtmlTags(markdown: string): string[] {
  // Skip fenced and inline code, where a tag is text, not markup.
  const prose = markdown.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '')
  const found = new Set<string>()
  for (const match of prose.matchAll(/<\/?([a-zA-Z][a-zA-Z0-9-]*)(?=[\s/>])/g)) {
    const tag = match[1]!.toLowerCase()
    if (!ALLOWED_TAGS.has(tag) && !isComponent(tag)) found.add(tag)
  }
  return [...found].sort()
}

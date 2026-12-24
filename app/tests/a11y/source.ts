/**
 * Helpers for the accessibility checks in this folder: read the app's .vue
 * files and pull out their <template> markup, so a test can look for
 * patterns the standard bans (docs/development/accessibility.md).
 *
 * These are static checks on source text, not a browser audit. They catch
 * the regressions that are easy to reintroduce by hand; the standard's
 * manual checklist covers the rest.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

export const APP_ROOT = fileURLToPath(new URL('../../', import.meta.url))
export const SRC_ROOT = join(APP_ROOT, 'app')

export interface VueFile {
  /** Path relative to app/, e.g. "app/components/app/AppTopBar.vue". */
  path: string
  source: string
  /** The <template> block (from its opening tag to the last </template>), or ''. */
  template: string
  /** Every <style> block, concatenated. */
  style: string
}

function walk(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(full))
    else if (entry.name.endsWith('.vue')) out.push(full)
  }
  return out
}

function templateOf(source: string): string {
  const start = source.indexOf('<template')
  const end = source.lastIndexOf('</template>')
  return start === -1 || end === -1 ? '' : source.slice(start, end)
}

function stylesOf(source: string): string {
  return [...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n')
}

export function vueFiles(): VueFile[] {
  return walk(SRC_ROOT).sort().map((full) => {
    const source = readFileSync(full, 'utf8')
    return {
      path: relative(APP_ROOT, full),
      source,
      template: templateOf(source),
      style: stylesOf(source),
    }
  })
}

/** 1-based line number of a character offset within `text`, offset by where `text` starts in `source`. */
export function lineOf(source: string, text: string, index: number): number {
  const base = source.indexOf(text)
  return source.slice(0, Math.max(0, base) + index).split('\n').length
}

/**
 * Opening tags in a template, with their attribute text. Handles attribute
 * values that contain ">" (Vue expressions such as `a > b`) by skipping over
 * quoted strings.
 */
export function openingTags(template: string, name: string): { attrs: string, index: number }[] {
  const re = new RegExp(`<${name}(?=[\\s/>])((?:[^>"']|"[^"]*"|'[^']*')*)>`, 'g')
  return [...template.matchAll(re)].map(m => ({ attrs: m[1] ?? '', index: m.index ?? 0 }))
}

/** Names imported from @lucide/vue in a file's script. */
export function lucideImports(source: string): string[] {
  const names: string[] = []
  for (const m of source.matchAll(/import\s*\{([^}]*)\}\s*from\s*'@lucide\/vue'/g)) {
    for (const part of (m[1] ?? '').split(',')) {
      const name = part.trim().replace(/^type\s+/, '').split(/\s+as\s+/).pop()?.trim()
      if (name && !part.trim().startsWith('type ')) names.push(name)
    }
  }
  return names
}

import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import { bakeWikiDataModule } from './wiki/bake'
import { movedNoteRedirects } from './wiki/moved'
import { sanitizeBody } from './wiki/sanitize'
import { cleanTocLabels } from './wiki/toc'
import { escapeEditorialBrackets, isTranscriptionFile } from './wiki/transcription'
import { replaceObsidianCallouts, replaceWikiLinks } from './wiki/vault'

const PAGE_CACHE = { isr: true, headers: { 'Netlify-Vary': 'cookie=uapgdb-theme' } }

/**
 * Sent on every response, pages and API alike. The enforced CSP only carries
 * directives that can't break the site (no framing, no plugins, no <base>
 * hijack). The full policy runs report-only until it has been checked in a
 * browser console on the live site; see docs/security/security-standard.md §5.
 */
const SECURITY_HEADERS = {
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
  'Content-Security-Policy': "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
  'Content-Security-Policy-Report-Only': [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://www.youtube.com https://s.ytimg.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "img-src 'self' data: blob: https://i.ytimg.com https://*.wikimedia.org",
    "font-src 'self' data: https://fonts.gstatic.com",
    // The diagram export (useDiagramExport) fetches the web fonts to embed them.
    "connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com",
    "media-src 'self' blob:",
    "frame-src https://www.youtube.com https://www.youtube-nocookie.com",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '),
}

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  // Tailwind v4 is wired up through its Vite plugin below, not the (v3-era) Nuxt module.
  modules: ['shadcn-nuxt', '@nuxt/content'],
  css: ['~/assets/css/main.css'],
  app: {
    head: {
      htmlAttrs: { lang: 'en' },
    },
  },
  // Cache every page's HTML at Netlify's CDN until the next deploy (a deploy
  // purges it), so a repeat visit never waits on a cold function. Pages only:
  // the /api routes take query strings, and those are left uncached rather
  // than trusting the cache key to include them. The theme is rendered from
  // its cookie (useThemeHead), so the cache varies on that cookie, or one
  // visitor's theme would be served to everyone. `isr` only has an effect on
  // the Netlify and Vercel presets; local dev and preview don't cache.
  routeRules: {
    '/**': { headers: SECURITY_HEADERS },
    '/': PAGE_CACHE,
    '/videos': PAGE_CACHE,
    '/analyses': PAGE_CACHE,
    '/wiki/**': PAGE_CACHE,
    ...movedNoteRedirects(),
  },
  content: {
    renderer: { anchorLinks: false },
  },
  nitro: {
    // pdf.js fetches these at runtime while drawing a document: WebAssembly
    // image decoders (JBIG2 and JPEG 2000, common in scanned government
    // files), CMaps, the standard fonts and ICC profiles. Served from the
    // site, straight out of the installed package, so they always match the
    // pdf.js version and never sit in git. See app/utils/pdf.ts.
    publicAssets: ['wasm', 'cmaps', 'standard_fonts', 'iccs'].map(dir => ({
      baseURL: `/pdfjs/${dir}`,
      dir: fileURLToPath(new URL(`./node_modules/pdfjs-dist/${dir}`, import.meta.url)),
      maxAge: 60 * 60 * 24 * 30,
    })),
    virtual: {
      // The vault lives beside the app in the repo, so it exists while this
      // builds — but it is not traced into the deployed server bundle. Scan it
      // now and inline the result; the routes never touch the filesystem.
      // Consequence: editing a note requires a dev-server restart to see it in
      // the sidebar tree, the graph, or a hover preview (the page body itself
      // still hot-reloads through @nuxt/content).
      '#wiki-data': () => bakeWikiDataModule(),
    },
  },
  vite: {
    plugins: [tailwindcss()],
    resolve: {
      alias: {
        // three-globe's WebGPU heatmap is unused; see the stub for why it's cut.
        'three/webgpu': fileURLToPath(new URL('./app/lib/three-webgpu-stub.ts', import.meta.url)),
        'three/tsl': fileURLToPath(new URL('./app/lib/three-webgpu-stub.ts', import.meta.url)),
      },
    },
  },
  shadcn: {
    prefix: '',
    componentDir: '@/components/ui'
  },
  hooks: {
    // Obsidian's [[wikilinks]] and `> [!type]` callouts aren't markdown, so
    // rewrite both into things @nuxt/content understands before parsing.
    'content:file:beforeParse'(ctx) {
      if (ctx.collection.name !== 'wiki') return
      const body = replaceObsidianCallouts(replaceWikiLinks(String(ctx.file.body)))
      // A transcription's square brackets are editorial marks, not MDC spans.
      ctx.file.body = isTranscriptionFile(String(ctx.file.id)) ? escapeEditorialBrackets(body) : body
    },
    // A heading carrying an MDC component gets that component's body text
    // flattened into its TOC entry — see ./wiki/toc.ts.
    'content:file:afterParse'(ctx) {
      if (ctx.collection.name !== 'wiki') return
      // Notes are written from transcripts and web pages, so treat them as
      // untrusted: strip markup that could run script, embed another site or
      // restyle the page before it reaches the database. See ./wiki/sanitize.ts.
      sanitizeBody(ctx.content?.body as { value?: unknown } | undefined)
      cleanTocLabels(ctx.content?.body)
    },
  },
})
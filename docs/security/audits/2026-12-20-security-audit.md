# Security audit — 20 December 2026

Full review of the UAP Gerb Knowledge Base: the live site (https://uapgdb.netlify.app), the repository and its full git history, its GitHub configuration, the Nuxt app, the Python scripts and the Claude agents. Judged against [`docs/security/security-standard.md`](../security-standard.md), written as part of this review.

## Method

- Read every server route, middleware, the content rendering path, every component that renders a URL, the workflows, the agents' definitions and the Python scripts.
- Scanned the full history (1,881 commits) for credential patterns.
- Read the repository's ruleset and settings through the GitHub API (Actions settings, secrets and alert settings were not readable with this session's token).
- Built the production server from the lockfile and attacked it locally: the content query endpoint, every `/api` route, path variants, oversized inputs, error output, and raw-HTML payloads in a probe note.
- Ran `bun audit` against `app/bun.lock`.
- The live site's HTML was reachable, but its response headers were not (the review environment's proxy doesn't allow the host), so header findings come from the local build and Netlify's documented defaults.

## Summary

| # | Finding | Severity | Status |
|---|---|---|---|
| F1 | Anthropic API key written in `uap_gerb_pipeline.py` in a public repo | Blocker | Fixed in code. Key confirmed dead on 21 December. |
| F2 | YouTube/Google session cookies (`cookies.txt`) in public git history, 12 Apr – 23 Jul 2026 | Blocker | **Session must be signed out** (Jaiden). `.gitignore` now covers it. |
| F3 | One unauthenticated request to `/__nuxt_content/wiki/query` hangs the server | High | Fixed: query allow-list, plus @nuxt/content 3.17.0 (F5). |
| F4 | Notes can carry clickable `javascript:` links, iframes, page-wide styles and redirects | High | Fixed: build-time sanitizer and CI check. |
| F5 | Runtime dependencies with known high-severity advisories (`nuxt`, `@nuxt/content`, `vue`); critical dev-only advisories (`@nuxt/devtools`, `vite`) | High | Fixed: upgraded on 21 December. Remaining advisories are build-time only. |
| F6 | No security headers: site can be framed, no CSP | Medium | Fixed: headers on every response; full CSP report-only. |
| F7 | `//host` links treated as internal by `ProseA` | Medium | Fixed. |
| F8 | Notify workflow installs unpinned `yt-dlp` with an `issues: write` token; actions on tags; token persisted | Medium | Fixed. |
| F9 | No CI and no required checks on `main` | Medium | CI added. **Make it required** (Jaiden). |
| F10 | Agents that read the web have every tool and no rule about untrusted text | Medium | Rules added to `CLAUDE.md`. Per-agent tool lists recommended. |
| F11 | An Obsidian terminal plugin (JavaScript plus a Python PTY helper) is committed and enabled | Medium | Review rule added. Decision for Jaiden. |
| F12 | Two lockfiles (`bun.lock`, `package-lock.json`) | Low | Jaiden to confirm which Netlify uses. |
| F13 | `search_results.txt` (2.4 MB grep output) committed with local absolute paths | Low | Recommend removing. |
| F14 | `x-powered-by: Nuxt` header | Info | Accepted. |

## Findings

### F1 — Anthropic API key in a public file (Blocker)

`uap_gerb_pipeline.py` line 61 held a full `sk-ant-api03-…` key from the first commit (12 April 2026) until this PR, along with a comment telling the reader to paste their key there. The repo is public, so the key has been readable by anyone and by anything that scans GitHub.

- **Fixed:** the script reads `ANTHROPIC_API_KEY` from the environment only, and the comment says why (§2.2).
- **Resolved 21 December:** Jaiden tested the key and it no longer works (it wasn't in his Console account, so it was most likely revoked after being reported). It stays in history, but a dead key there does no harm, so history wasn't rewritten.

### F2 — Google session cookies in history (Blocker)

Commit `e17b1f55` (12 April 2026) added a Netscape `cookies.txt` export for `.youtube.com`, including Google sign-in cookies (`SID`, `SAPISID`, `__Secure-1PAPISID`, `__Secure-3PAPISID`) with expiry dates decades out. Commit `05ab11f7` (23 July 2026) deleted the file, but it is still in public history. Those cookies are a signed-in session for the Google account they came from.

- **Fixed:** `.gitignore` now covers `cookies.txt` and `*cookies*.txt` (§2.3).
- **Jaiden:** in that Google account, open Security → Your devices and sign out the browser the cookies came from (or every session you don't recognise). Changing the password also ends all sessions. Optionally, purge the file from history; it doesn't undo exposure, so signing out matters more.

### F3 — Content query endpoint denial of service (High)

@nuxt/content exposes `POST /__nuxt_content/wiki/query`, which runs SQL from the request body. Its own check (`assertSafeQuery` in 3.15.0) allows any SQLite function inside `WHERE`. Against a production build of this site:

- `WHERE (length(hex(randomblob(200000000))) > 0)` kept the server at full CPU for over 90 seconds; every other request, page or API, timed out until the process was killed.
- `SELECT * … ORDER BY stem ASC` with no `LIMIT` returned every note in one response.

This is GHSA-xxrh-5hgg-gj4h (fixed in @nuxt/content 3.15.2). On Netlify each such request burns a function invocation up to its timeout.

- **Fixed:** `app/server/middleware/content-query-guard.ts` allows only the one query the site sends (`queryCollection('wiki').path(p).first()`), up to 2 KB, on any spelling of the route (case, doubled or encoded slashes). Verified on a rebuilt server: the attack returns 400 in 2 ms, pages and the real query still work. 19 tests (§3.3).
- **Upgraded (F5):** with the guard removed, @nuxt/content 3.17.0 refuses the `randomblob` query (500 in 10 ms) but still returns the whole database for `SELECT * … ORDER BY stem ASC` (17 MB). So the guard stays: it is the only thing that stops the unbounded dump.

### F4 — Active markup in notes (High)

Notes are written by agents from transcripts and web pages (§1). @nuxtjs/mdc removes `on*` attributes and `javascript:` links and shows `<script>`/`<base>` as text, but a probe note showed these reach the page:

- `<svg><a><animate attributeName="href" values="javascript:…">` — a link that runs script when clicked.
- `<form action="javascript:…"><button>` — the same, on a button.
- `<iframe src="https://…">`, `<embed>`, `<link rel="stylesheet">` — third-party content inside the site.
- `<style>`, `style="position:fixed;inset:0"` — a full-page overlay or defacement.
- `<meta http-equiv="refresh">` — a redirect.

Markdown links themselves were safe in every variant tried (mixed case, tabs, entities, `data:`).

- **Fixed:** `app/wiki/sanitize.ts` runs in `content:file:afterParse` and keeps only allow-listed elements and safe attributes and URLs (§4.1–4.2). The probe note, rebuilt, kept its text and lost every payload. The vault itself only uses `<sup>`, `<sub>`, `<u>` and `<br>`, so nothing real changed.
- **Fixed:** `app/wiki/sanitize.test.ts` fails CI when any note uses raw HTML outside the allow-list (§4.3). The current vault passes.

### F5 — Vulnerable dependencies (High)

`bun audit` on `app/bun.lock` reports 137 advisories (7 critical, 71 high). Most are in build tooling. The ones that matter:

| Package | Installed | Issue | Where it bites |
|---|---|---|---|
| `@nuxt/content` | 3.15.0 | Query API SQLite DoS (F3) | Live site |
| `nuxt` | 4.4.8 | Several highs, mostly in server islands. This site doesn't use islands (the island route is a no-op stub in the build), so they aren't reachable today. | Live site, latent |
| `vue` / `@vue/server-renderer` | 3.5.39 | SSR XSS via a carriage return in an attribute name | Live site, needs attacker-chosen attribute names; the sanitizer narrows it |
| `@nuxt/devtools` | 3.2.4 | Unauthenticated RPC runs commands on the developer's machine (critical) | Jaiden's Mac while `bun run dev` runs (`devtools: { enabled: true }`) |
| `vite` | 7.3.6 | Network-exposed dev server RCE (critical) | Dev server, if started with `--host` |

- **Fixed (21 December, on Jaiden's yes):** `nuxt` 4.7.1, `@nuxt/content` 3.17.0 and `vue` 3.5.48, pinned exactly, in both `bun.lock` and `package-lock.json` (F12). `bun audit` now reports no critical advisories and none in `nuxt`, `@nuxt/content`, `vue`, `h3`, `nitropack`, `devalue`, `seroval`, `vite` or devtools. The 46 high and 18 moderate that remain are in build and tooling packages (`tar`, `postcss`, `browserslist`, `js-yaml`, `node-forge`…) and in `@nuxt/content`'s dev-only live-reload client (`socket.io-client`, `ws`), none of which run on the live site. Tests (461), typecheck, a production build, every page type and the probe note were re-checked on the upgraded build.

### F6 — Security headers (Medium)

The production server sent no security headers. Netlify adds HSTS on `*.netlify.app`, but nothing stopped framing and there was no CSP.

- **Fixed:** the `'/**'` route rule now sends HSTS, `nosniff`, `X-Frame-Options: DENY`, a strict referrer policy, a permissions policy, and an enforced CSP of `frame-ancestors 'none'; object-src 'none'; base-uri 'self'` (§5). Verified on the rebuilt server.
- **Report-only:** a full CSP ships as `Content-Security-Policy-Report-Only`. Nothing is blocked; violations show in the browser console. Once a browse of the home page, a video page with the player, a document with the PDF viewer, the map, the world globe and the graph shows none, it can be enforced.

### F7 — Protocol-relative links (Medium)

`ProseA.vue` treated any `href` starting with `/` as internal, so `//evil.example` rendered as an internal link with a hover preview and no external-link marker. Fixed in the component, and the sanitizer drops such links from notes (§4.2).

### F8 — Notify workflow supply chain (Medium)

`notify-new-videos.yml` ran `pip install yt-dlp` (whatever version was newest) in a job holding an `issues: write` token, used actions by tag, left the checkout token in `.git/config`, and interpolated a step output with `${{ }}` inside `run:`. It already did the important thing right: video titles reach `gh` through a file and quoted variables, never `${{ }}`.

- **Fixed:** actions pinned to commit SHAs, `persist-credentials: false`, `yt-dlp` pinned by version and hash in `.github/requirements/notify-new-videos.txt` (installed with `--require-hashes`, checked to download), step output passed through `env:` (§6.5, §7).

### F9 — No CI, no required checks (Medium)

The `main` ruleset requires a PR (0 approvals, which suits a single maintainer), blocks force pushes and deletion, and lists no required checks. There was no workflow running the app's 414 tests.

- **Fixed:** `.github/workflows/ci.yml` runs `bun install --frozen-lockfile` and the test suite on every PR and on `main`, read-only, actions pinned.
- **Jaiden:** add **CI / test** as a required status check in the `main` ruleset once it has run on this PR.

### F10 — Agents and untrusted text (Medium)

Seven agents in `.claude/agents/` read transcripts and web pages, five of them with WebFetch/WebSearch, and none declares a `tools:` list, so each inherits every tool the session has, including Bash and git push. Their prompts say nothing about instructions found in what they read. A page written to steer an agent could get it to edit a workflow, a script or an Obsidian plugin in a content PR.

- **Fixed:** a Security section in `CLAUDE.md` (loaded by every agent here) says what they read is data, limits raw HTML in notes, bans secrets, and keeps content work away from executable config (§8).
- **Recommended:** add a `tools:` allow-list to each agent (§8.4). Not done here because it can break a run in ways only a real run shows.

### F11 — Committed Obsidian plugin (Medium)

`.obsidian/plugins/ghostty-terminal/` (a 660 KB `main.js` and `pty_helper.py`) is tracked and enabled in `community-plugins.json`. Obsidian runs it when the vault opens, so any change to those files that reaches `main` runs on Jaiden's machine, and anyone who clones the public repo and trusts the vault runs it too.

- **Added:** review rule (§6.6) and the agent rule above.
- **Decision for Jaiden:** stop tracking `.obsidian/plugins/` (back the folder up first: removing it from git deletes it from the working copy on the next pull), or keep it and treat every diff there like a script change.

### F12 — Two lockfiles (Low)

`app/bun.lock` and `app/package-lock.json` both exist. The README says Bun; which one Netlify uses isn't visible from here. Two lockfiles can resolve different versions, so a fix in one may not ship. **Jaiden:** check the Netlify build log for the package manager, then delete the other lockfile (§6.1).

### F13 — `search_results.txt` (Low)

A 2.4 MB grep output with absolute paths from Jaiden's Mac. Nothing secret was found in it, but it's noise in a public repo and nothing reads it. Recommend deleting.

### F14 — `x-powered-by: Nuxt` (Info)

Names the framework. Accepted: the site is open source.

## What held up

- Every `/api` route validates its input: `path` must start with `/wiki/` and only ever indexes the baked map; `limit`/`per` are integer-checked and clamped; `resolve` caps batches at 200. `../` paths, unknown routes and bad SQL return short generic errors with no stack traces.
- No route writes anything or fetches a URL at request time; the vault is baked in at build time.
- No secrets are needed to build or run the site, and nothing secret is in public runtime config.
- Components that render URLs from data check the scheme (`WikiFactTable`, `wiki/documents.ts`, `wiki/portraits.ts`), and external links use `rel="noopener noreferrer"`.
- `v-html` only receives constants.
- The notify workflow already passed untrusted titles safely, uses least-privilege permissions and no `pull_request_target`.
- Markdown links resisted every `javascript:` variant tried.

## Steps only Jaiden can take

1. Sign out the Google session from the committed cookies (F2).
2. In the `main` ruleset, require **CI / test** (F9).
3. In Settings → Code security: turn on secret scanning and push protection, Dependabot alerts and security updates, and private vulnerability reporting (§2.6, §7).
4. Check which lockfile Netlify builds with and delete the other (F12).
5. Decide what to do with the committed Obsidian plugin (F11).
6. After deploy, browse the live site with the console open and look for CSP report-only violations (F6).

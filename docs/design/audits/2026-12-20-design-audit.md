# Design audit, 20 December 2026

The web app (`app/`) checked against [`../design-system.md`](../design-system.md), at `main` `cd607d6`. Read from the code, plus the live site (uapgdb.netlify.app) at 600 px wide for the drawer check. Figma wasn't available. Accessibility is left to its own audit.

This file sits in `docs/design/audits/` so PR audits don't mistake it for the standard.

## Top fixes

1. **Fixed in this PR:** on phones and tablets the theme picker opened behind the menu drawer (B1).
2. **Fixed in this PR:** `duration-fast` and `duration-base` produced no CSS, so about 25 transitions ran at Tailwind's 150 ms default (B2).
3. **Fixed in this PR:** the category badge on video pages had dark text on green in the light theme while every other entry had white (B3).
4. **Next:** 130 one-off `text-[Npx]` classes and 164 px font sizes in scoped CSS, 22 distinct sizes, collapse to the type roles; the uppercase mono label alone has 6 sizes and 8 trackings (W1).
5. **Next:** declared weights that aren't loaded: mono 600 renders 700 in about 70 places, and display 800 renders 700 (W7, Decision D2).

## Scorecard

Counts before this PR, so a re-run can show progress. Template counts are from `.vue`/`.ts` files; CSS counts from scoped `<style>` blocks.

| Check | Count | After this PR |
|---|---|---|
| A1 Colour literals outside `main.css` | 21 graph fallbacks (5 of them duplicated), 2 single-theme colours, 3 with a reason (paper, PDF selection, mask), 5 raw shadows | 21 / 0 / 3 / 5 |
| A2 Palette classes (`text-gray-500`) | 0 | 0 |
| A3 Single-theme overrides of a role | 2 | 0 |
| A4 Off-grid spacing (5, 7, 9, 13 px; `py-[7px]`) | 41 | 41 |
| A5 Font sizes outside the roles | 130 template + 164 CSS | same; tokens now exist |
| A5 Tracking values outside the scale | 82 template + 55 CSS, 15 distinct values | same |
| A6 Off-scale radius (8 px, 5 px, raw 6 px, 999px/50%) | 26 | 26 |
| A7 App-level z-index magic numbers | 7 | 0 |
| A8 Raw breakpoint media queries | 13 (900/901, 640, 479, 30rem) | 13 |
| A9 Raw `<button>` in feature code | 58 in 24 files | 58 |
| A10 Repeated hand-built patterns | 4 (page title ×6, section eyebrow ×4, map control ×2, toggle groups ×8 files) | 4 |
| A13 Primitives off upstream | 3 (Button, Badge, Card), all deliberate, now documented | documented |
| A14 Icon libraries | 1 | 1 |
| A15 Motion: broken utilities / raw durations | ~25 elements / 6 | 0 / 6 |
| A16 Dead tokens / unused primitives | ~35 tokens / 3 (Input, Table, ScrollArea) | same |
| A17 Static inline styles | 3 | 3 |
| A18 Font weights used but not loaded | 2 | 2 |

## Broken (fix first)

### B1. The theme picker opens behind the mobile drawer. Fixed in this PR.
- **Where:** `app/app/layouts/default.vue:110` (drawer `z-index: 60`) against `components/ui/popover/PopoverContent.vue` (`z-50`, portalled to `<body>`).
- **What:** below 901 px, opening Appearance in the drawer drew the theme grid under the drawer; only a sliver showed beside it. Seen on the live site at 600 px.
- **Fix made:** named layers in `main.css` (`--z-scrim` 45, `--z-drawer` 50, `--z-overlay` 50); the drawer now sits at the overlay layer, so portalled overlays paint above it. Top bar, dock, reading progress, loader and veil use the same tokens, values unchanged.
- **Effort:** done.

### B2. `duration-fast`, `duration-base` and `duration-slow` generated no CSS. Fixed in this PR.
- **Where:** `main.css` `@theme` (tokens declared as `--duration-*`); utilities in `ui/button/index.ts`, `AppBrand`, `AppSidebarTree`, `AppSidebarRail`, `AppThemeSwitcher`, `AnalysisSelect`, `GraphMapPixi` (about 25 elements, including every Button).
- **What:** Tailwind 4 builds `duration-*` from `--transition-duration-*`. Compiled with Tailwind 4.3.2, `duration-fast` and `duration-base` returned no rule, so these transitions ran at the 150 ms default instead of 120 / 180 ms.
- **Fix made:** `--transition-duration-fast|base|slow` in `@theme`, pointing at the existing `--duration-*` values.
- **Effort:** done.

### B3. The category badge looked different on video pages. Fixed in this PR.
- **Where:** `components/wiki/WikiVideoHero.vue:331` and `pages/wiki/[...slug].vue:467`.
- **What:** both added a light-theme-only override to the same `<Badge>`. The entry page forced white on a hard-coded 28% green; the video hero forced dark `--foreground` text on green, the look the other comment calls "a mistake". Both predate the light `--primary` moving to 28% in `main.css`, which made them unnecessary.
- **Fix made:** both overrides and their class removed; the badge uses `bg-primary text-primary-foreground` in every theme (4.72:1 in light, per the `main.css` note).
- **Effort:** done.

## In the way (fix next)

### W1. Type sizes and tracking drift

*Dec 23: the 15 px and 17 px sizes are done in PR #44 (Decision D1). The other one-off sizes stay for batch 2, under the no-magic-numbers rule.*
- **Where:** 130 `text-[Npx]` in 44 files (`text-[11px]` ×38, `[10px]` ×26, `[13px]` ×21, `[14px]` ×10, then 12 more values); 164 `font-size: Npx` in scoped CSS (13 px ×26, 10.5 ×21, 11 ×20, 10 ×19, 14 ×14, 12 ×11, 15 ×9, 12.5 ×8, 9 ×6, 13.5 ×6, and 12 more). The uppercase mono label appears about 85 times at 9, 10, 10.5, 11, 11.5 and 13 px with tracking from 0.04 to 0.14em.
- **Costs:** labels that should match don't (10 vs 10.5 vs 11 px side by side), and every new component picks again.
- **Fix:** `font-mono text-label uppercase` and `font-mono text-micro uppercase`, `text-ui` for 13 px, `text-xs`/`text-sm` for 12/14 px; snap per standard section 4.3. Tokens are in `main.css` as of this PR.
- **Effort:** mechanical, with a look at each screen; 50 files.

### W2. Type roles defined but bypassed
- **Where:** the page title class string (`font-display text-[clamp(32px,5vw,56px)] font-extrabold uppercase leading-none tracking-[0.02em]`) is copied in `pages/index.vue`, `pages/videos/index.vue`, `pages/analyses/index.vue`, `pages/world/index.vue`, `pages/wiki/[...slug].vue`, and again in CSS in `WikiVideoHero.vue:262`. `.wiki-prose` in `[...slug].vue` re-creates h2/h3 with `@apply text-[30px]`/`text-[24px]` instead of `var(--text-h2)`/`var(--text-h3)`.
- **Fix:** a `--text-display` token (or a `PageTitle` component) and the heading variables in `.wiki-prose`.
- **Effort:** small refactor, 7 files.

### W3. Card radius drift
- **Where:** hand-built card surfaces at 8 px in 12 places (`HomeMostReferenced`, `WikiRecord`, `WikiDocument` ×2, `WikiAffiliations`, `WikiTranscriptionLink`, `WikiPersonVideos`, `WikiDocumentViewer` ×2, `WikiPersonConnections`, `WikiPersonGlance` ×2), raw 6 px in 5, 4 px (`var(--radius-lg)`) in 21; `rounded-[5px]` ×3 in `AppThemeSwitcher`.
- **Costs:** cards side by side on an entry page have visibly different corners.
- **Fix:** `var(--radius-lg)` for cards (Decision D3); 6 px as `var(--radius-xl)`; swatches `rounded-sm`.
- **Effort:** mechanical once D3 is decided.
- **Status (Dec 23):** done in PR #44. D3 decided (one card radius, 0.25 rem); the 12 cards use `var(--radius-lg)` and the five raw 6 px corners use `var(--radius-xl)`. The `rounded-[5px]` swatches are left for batch 2.

### W4. Section eyebrow heading copied four times
- **Where:** `HomeFeatured.vue:37`, `HomeRecentVideos.vue:39`, `HomeRecentAnalyses.vue:25`, `HomeMostReferenced.vue:66` (identical `font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-primary`).
- **Fix:** one `SectionEyebrow` (or `HomeSectionHeader` with its "All videos" link slot) component.
- **Effort:** small refactor.

### W5. Hand-built controls
- **Where:** 58 raw `<button>` in 24 files. Most are legitimate custom controls (timeline lanes, PDF pager, map pins). Three patterns should be shared: toggle buttons and groups built from `aria-pressed` buttons in 8 files (`HomeMostReferenced`, `WikiTimeline`, `WikiRecord`, `WikiPersonConnections`, `WorldPlaceList`, `DiagramDialog`, `DocumentPdfFrame`, `AppThemeSwitcher`); the translucent map-control icon button written twice in `GraphMapPixi.vue:1925,1990`; and a hand-built select trigger in `AnalysisSelect.vue:33`.
- **Fix:** add shadcn-vue `toggle-group` (needs your OK to install) or an app `SegmentedControl`; a Button `variant="glass"` for map controls; Button `variant="outline"` styling for the select trigger.
- **Effort:** small refactor per pattern.

### W6. Shell breakpoint outside Tailwind
- **Where:** `@media (max-width: 900px)` / `(min-width: 901px)` in `layouts/default.vue` and `main.css` (×6), plus 640 px, 479 px and 30rem queries in components, while templates use `sm`/`md`/`lg`/`xl`.
- **Fix:** `--breakpoint-shell: 901px` in `@theme` (Decision D4), then `shell:`/`max-shell:` variants or `@media (width >= theme(--breakpoint-shell))`.
- **Status (Dec 23):** done in PR #44. D4 decided; `--breakpoint-shell: 56.3125rem`, every 900/901 media query and the three script checks now use it.
- **Effort:** small.

### W7. Weights used that aren't loaded
- **Where:** the Google Fonts URL in `main.css` loads JetBrains Mono 400/500/700 and Chakra Petch 400 to 700. Mono is set to 600 about 70 times (including the Badge base), display to 800 about ten times (`--fw-h1`, `font-extrabold` page titles).
- **Costs:** the code says one weight and the screen shows another (700 in both cases).
- **Fix:** Decision D2.
- **Status (Dec 23):** done in PR #44. D2 decided (semibold): mono 600 is loaded and uppercase labels written as bold use semibold. Display 800 still renders 700.
- **Effort:** a URL change or a find-and-replace, once decided.

## Taste (tidy when touching the file)

- **T1. Dead tokens and primitives.** `--slate-50…950`, `--green-400…700`, `--text-display-*`, `--text-lead`, `--text-large`, `--text-blockquote`, `--text-subtle`, `--text-code`, `--text-small` (its `--lh-small` is 14 px, likely a typo), `--lh-sm`, `--lh-xs`, `--space-1/5/12`; `components/ui/input`, `table`, `scroll-area` are never imported (`@tanstack/vue-table` may go with Table).
- **T2. Two names for the motion tokens.** `--dur-*` (about 85 uses) and `--duration-*` (10 uses) in scoped CSS; use `--dur-*`. Raw `0.12s ease` in `WikiMap.vue:1128,1131`, `600ms` and `700ms` transitions elsewhere.
- **T3. Off-grid spacing.** 5 px ×19, 7 px ×11, 9 px ×4, 13 px ×3 in scoped CSS; `py-[7px]` ×3 in `AppSidebarTree`.
- **T4. Colour literals.** The graph fallback palette is duplicated in `GraphMapPixi.vue:476` (import it from `utils/graphLab.ts`). `ProseA.vue:146` (`#fff` paper) and `DocumentPdfFrame.vue:989` (selection tint) are fine but want a one-line reason. Five scoped `box-shadow` values use raw `rgb(0 0 0 / a)` (`ProseA.vue:147`, `WikiTimeline.vue:802`, `DocumentPdfFrame.vue:785,863,918`) where `shadow-sm` or `shadow-popover` would do.
- **T5. Page widths as literals.** `max-w-[760px]` ×4, `[1100px]` ×2, `[1180px]` ×1: add `--container-reading`, `--container-wide`, `--container-rail` to `@theme`.
- **T6. Header height as a literal.** 56 px appears in `main.css` (loader, veil) and `WikiReadingProgress.vue` beside `h-14`; a `--header-h` token would keep them together.
- **T7. Pill radius spelled three ways.** `9999px` ×13, `999px` ×5, `50%` ×1: use `rounded-full` / `9999px`.
- **T8. Two shadow names, one value.** `--shadow-md` and `--shadow-popover` are identical; DropdownMenu and Tooltip use `shadow-md`, Popover and HoverCard `shadow-popover`. Pick `shadow-popover` for floating layers.
- **T9. Static inline styles.** `GraphMapPixi.vue:1732,1743,1754` (a radial vignette and `will-change`) could be classes.

## Fix batches

1. **Done in this PR:** B1, B2, B3; z-layer and type-role tokens added.
2. **Type roles:** W1 and W2 together, file by file, screen checked in light and dark. Biggest visual payoff.
3. **Decisions D2 and D3, then W7 and W3:** a URL or find-and-replace each.
4. **Shared controls:** W4, W5 (toggle group needs a package install).
5. **Shell and tidy:** W6, then T1 to T9 as files are touched.

## Not checked

- Figma: not reachable, so no comparison with designed screens.
- The external `ds/tokens.css` kit the themes came from: not in the repo. Decision D6 (Dec 23): retired; `main.css` is the source.
- Live site: only the home page and drawer at 600 px, light theme. Other screens were read from code.
- The changes in this PR weren't built locally (that needs `npm install`); the CSS changes were compiled with Tailwind 4.3.2 to confirm the new utilities and tokens resolve. The Netlify deploy preview is the build check.

## What's already right, and should stay

- Colour discipline: no palette classes, no `bg-white`/`text-black`, and nearly every colour goes through a token in all four themes.
- One category-colour map (`utils/category.ts`), read by canvas and WebGL through `useThemeTokens()`.
- A single focus-ring rule, a single link treatment scoped to prose, and thin theme-aware scrollbars, all in `main.css`.
- About 24 reduced-motion branches covering the animations and larger transitions, and one shared eased image fade (`.ufo-fade`).
- One icon library; the customised Button, Badge and Card give the site its look and are used consistently through their variants.
- Comments explain every non-obvious value; keep that habit.

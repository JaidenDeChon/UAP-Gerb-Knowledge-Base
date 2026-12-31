# UAP Gerb Knowledge Base design system

The standard for the web app in `app/` (uapgdb.netlify.app). It describes the system the code already has, cleaned up where the code disagrees with itself. Pull-request design audits judge changes against this file.

- **Derived from:** `main` at `cd607d6`, 20 December 2026.
- **Audit against this standard:** [`audits/2026-12-20-design-audit.md`](audits/2026-12-20-design-audit.md).
- **Out of scope:** accessibility (covered by its own audit). Contrast is only mentioned where a token choice causes it.

## 1. Summary and sources

| | |
|---|---|
| Stack | Nuxt 4.4, Vue 3.5, `@nuxt/content` 3.15, Tailwind 4.3 via `@tailwindcss/vite` (no Tailwind config file) |
| UI system | shadcn-vue (`components.json`: style `new-york`, base colour `neutral`, CSS variables on), primitives from reka-ui 2.10, variants with `class-variance-authority`, merged with `cn()` (`app/lib/utils.ts`) |
| Icons | Lucide, through `@lucide/vue` |
| Token source | `app/app/assets/css/main.css` (the only theme file) |
| Size | 144 Vue files; about 6,200 lines of scoped `<style>` across 58 of them |

Sources used: the code. Not used: Figma (no connector in this session and no Figma link in the repo); Claude Design artifacts (none found for this site). The themes were first copied from an outside `ds/tokens.css` kit that isn't in the repo. Since Decision D6, `main.css` is the source of every token and the kit is retired.

## 2. Principles

1. **Feature code uses roles, never values.** Colours through semantic tokens (`bg-card`, `hsl(var(--muted-foreground))`), sizes through the type, radius, motion and z-index tokens below.
2. **Four themes, one token set.** Every colour role has a value in `light`, `sepia`, `dim` and `dark`. Nothing hard-codes a surface or text colour.
3. **The look is "declassified file":** Chakra Petch display caps, JetBrains Mono uppercase labels, Inter body, tight 2 to 6 px (0.125 to 0.375 rem) corners, one green accent, category tints for entity types.
4. **Tailwind utilities in templates; scoped CSS only where utilities can't reach** (rendered Markdown, SVG/canvas styling, complex state selectors). Both use the same tokens.
5. **Shared patterns become components.** A pattern built by hand a third time gets a component.

## 3. Colour

### 3.1 Format and mapping

Tokens are HSL channel triplets (`142.1 76.2% 28%`) declared per theme, mapped once in `@theme inline` as `--color-<name>: hsl(var(--<name>))`. Use them as Tailwind utilities (`bg-primary`, `text-muted-foreground`, `border-border`, with `/opacity` where needed) or in scoped CSS as `hsl(var(--name))` / `hsl(var(--name) / 0.5)`. Keep HSL; don't mix in oklch.

Themes are selected by `data-theme` on `<html>` (`light` default, `sepia`, `dim`, `dark`; `useTheme.ts`). The `dark:` variant matches `dark` and `dim`. A `.dark` class also maps to the dark theme for shadcn compatibility; don't use it in app code.

### 3.2 Semantic roles

| Token | Role | Notes |
|---|---|---|
| `background` / `foreground` | Page surface and body text | |
| `card` / `card-foreground` | Raised surfaces: cards, panels, the docked player | |
| `popover` / `popover-foreground` | Floating layers: popovers, menus, dialogs, dock | |
| `primary` / `primary-foreground` | The green accent: primary buttons, links in prose and `a[data-wiki-link]`, active nav marks, live dots | Light theme's primary is 28% lightness, not the 36.3% of the scale, so prose links and white-on-green clear 4.5:1 (comment in `main.css`). Sepia's primary (29%, with `--ring` and `--graph-node` following it) is contrast set by the accessibility standard (`docs/development/accessibility.md`). |
| `secondary` / `secondary-foreground` | Quiet filled controls | |
| `muted` / `muted-foreground` | Subdued fills; secondary text, meta, captions | `--muted-foreground` lightness (light 44%, sepia 38%) is contrast set by the accessibility standard (`docs/development/accessibility.md`); it is the floor for text, so never dim it further with opacity. |
| `accent` / `accent-foreground` | Hover and selected fills for rows and ghost/outline buttons | |
| `destructive` / `destructive-foreground` | Destructive actions only, as a fill behind `destructive-foreground` or on an icon; never as text colour | Light value (45%) is contrast set by the accessibility standard (`docs/development/accessibility.md`). Rare in this app (read-only site). |
| `border` | Hairlines and dividers between surfaces only | Use `border-border/50` for the softer shell dividers, as the top bar and sidebar do. |
| `input` | Text-field and other form-control borders | Must keep 3:1 against `background` and `card` in every theme; its values are contrast set by the accessibility standard (`docs/development/accessibility.md`). Don't use `border` for a field. |
| `ring` | Focus ring colour | The global `:focus-visible` rule draws it; don't restyle per component. |
| `overlay` + `--overlay-opacity` | Scrims behind drawers and dialogs | `hsl(var(--overlay) / var(--overlay-opacity))` |
| `graph-node`, `graph-edge` | Site-map graph defaults | |

Translucent tints of a role (`hsl(var(--primary) / 0.12)`) are fine for fills, and are how hover washes and selections are made. Don't make text translucent (`text-muted-foreground/70`); the accessibility standard bans it. Prefer the steps already in use: 0.04, 0.08, 0.12, 0.16, 0.25, 0.5, 0.6.

### 3.3 Domain colours: categories

Every vault category has a tint, `--graph-cat-<key>`, defined per theme in `main.css`. The one map from category to token is `CATEGORY_VAR` in `app/utils/category.ts`; timeline event kinds map through `TIMELINE_TINT` in the same file. Use `tintFor()`, `timelineTintFor()` or `categoryMark()` from there. Never write a category colour as a literal and never add a second map.

| Category | Token | Category | Token |
|---|---|---|---|
| People | `--graph-cat-people` | Concepts | `--graph-cat-concepts` |
| Organizations | `--graph-cat-orgs` | Documents | `--graph-cat-documents` |
| Operations | `--graph-cat-ops` | Videos | `--graph-cat-videos` |
| Events | `--graph-cat-events` | Analyses | `--graph-cat-analyses` |
| Locations | `--graph-cat-locations` | MOCs and Home | `--graph-cat-mocs` |

A new category needs a value in all four themes, an entry in `CATEGORY_VAR`, and a legend label in `CATEGORY_LABEL`.

### 3.4 Canvas and WebGL

Surfaces that can't read CSS variables (the Pixi graph, the globe) read the active theme's tokens at runtime with `useThemeTokens()` or `readGraphPalette()` / `readCategoryColors()` (`utils/graphLab.ts`). Literal hex fallbacks are allowed in one place only, `utils/graphLab.ts`, for SSR and no-canvas cases.

### 3.5 Rules

- No hex, `rgb()`, `hsl(<literal>)` or Tailwind palette classes (`text-gray-500`) in components. Exceptions must say why in a comment: an image mask (`rgb(0 0 0 / a)` stops in `.ufo-fade`), the white "paper" behind a scanned document thumbnail, pdf.js's text-selection tint.
- No light-theme-only (or any single-theme) overrides of a semantic role in a component. If a role is wrong in one theme, fix the token in `main.css` for that theme.
- There are no raw colour scales: the unused `--slate-*` and `--green-*` scales were deleted (Decision D5). Colours come only from the four theme blocks.

## 4. Typography

### 4.1 Families

| Token | Family | Used for |
|---|---|---|
| `--font-display` / `font-display` | Chakra Petch 400 to 700 | Headings, page titles, card titles, brand. Usually uppercase. |
| `--font-sans` / `font-sans` | Inter (variable 400 to 800, italic 400 to 600) | Body, UI text, buttons |
| `--font-mono` / `font-mono` | JetBrains Mono 400, 500, 600, 700 | Labels, eyebrows, counts, timestamps, badges, code |

All three load from Google Fonts by the `@import url(...)` that must stay first in `main.css`. Use only weights that are loaded: Chakra Petch has no 800, so an 800 title renders as 700. Small uppercase mono labels and micro text are semibold (600), decided in D2; 700 in mono is only for single glyphs and short codes such as map pin numbers, chain keys and the search prompt mark.

The site's Content Security Policy must allow the two Google Fonts origins: `https://fonts.googleapis.com` in `style-src` (the stylesheet) and `https://fonts.gstatic.com` in `font-src` (the font files). Any new font host has to be added to the CSP and to the third-party origin list in the security standard's CSP section (`docs/security/security-standard.md`, section 5), which lands with the security audit's PR.

### 4.2 Roles

Sizes are px because the code is px; line-heights are fixed. Tailwind's `text-xs`, `text-sm` and `text-base` are overridden in `@theme` to equal the roles below.

| Role | Family | Size / line-height | Weight | Tracking | How to write it |
|---|---|---|---|---|---|
| Page title | display, uppercase | `clamp(32px, 5vw, 56px)` / 1 | 700 | 0.02em | Today written out in 6 places; use one class or component (audit W2). |
| h1 (prose) | display | 48 / 48 | 700 | 0.006em | `.prose-ufo h1`, `var(--text-h1)` etc. |
| h2 | display | 30 / 36 | 600 | 0.012em | `var(--text-h2)` |
| h3 | display | 24 / 32 | 600 | 0.014em | `var(--text-h3)` |
| h4 / card title | display | 20 / 28 | 600 | 0.016em | `var(--text-h4)` |
| Lead | sans | 20 / 28 | 400 | 0 | `var(--text-lead)` |
| Body | sans | 16 / 28 | 400 | 0 | `text-base`, body default |
| Small | sans | 14 / 20 | 400 | 0 | `text-sm` |
| UI | sans | 13 / 20 | 400 to 600 | 0 | `text-ui` (new) |
| Caption | sans or mono | 12 / 16 | 400 to 500 | 0 | `text-xs` |
| Label | mono, uppercase | 11 / 16 | 600 | 0.08em | `font-mono text-label uppercase` (new) |
| Micro | mono, uppercase | 10 / 14 | 600 | 0.1em | `font-mono text-micro uppercase` (new) |
| Code | mono | 14 / 20 | 400 | 0 | `.prose-ufo code` |

`text-ui`, `text-label` and `text-micro` are Tailwind theme tokens (`--text-ui`, `--text-label`, `--text-micro` with their `--line-height` and, for the two label roles, `--letter-spacing`); `var(--text-label)` works in scoped CSS. A section eyebrow (the green "Featured" / "Recently processed" headings) is the Label role in `text-primary` with 0.14em tracking; that is the one allowed tracking exception and should live in one component (audit W4).

### 4.3 Rules

- A new size must be one of the roles. Snap: 9 to 10.5 px → Micro; 11 to 11.5 → Label; 12 to 12.5 → Caption; 13 to 13.5 → UI; 14 to 14.5 → Small; 15 to 17 → Body or Large (Decision D1); 22 → h4 or h3.
- Uppercase mono tracking is 0.08em (Label) or 0.1em (Micro); uppercase sans in buttons is 0.04em. Other values snap to the nearest of these.
- Headings use `font-display` (global base rule). Body copy never does.

## 5. Spacing and layout

- **Scale:** Tailwind's 4 px step (`--spacing` default). Used steps: 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 8, 10, 12, 14, 32. Scoped CSS uses the same px values (2, 4, 6, 8, 10, 12, 14, 16, 20, 24, 32). Odd px (5, 7, 9, 13) are off-scale; 1 and 3 px are fine for hairline offsets.
- **Page container:** `mx-auto px-8 pt-10 pb-32`, at one of three widths: reading 760 px (home, wiki entries), wide 1100 px (videos, analyses lists), reading plus table-of-contents rail 1180 px (wiki entries at `xl`). Use these three only (audit T5 proposes tokens).
- **Shell:** sticky top bar `h-14` (56 px, `scroll-padding-top: 3.5rem` matches); sidebar 280 px, or 64 px as an icon rail (`--ufo-sidebar-w`, set from `data-sidebar` on `<html>`); below the shell breakpoint the sidebar becomes a drawer over a scrim.
- **Breakpoints:** Tailwind defaults (`sm` 640, `md` 768, `lg` 1024, `xl` 1280, `2xl` 1536) for content, plus the shell breakpoint `--breakpoint-shell` (56.3125 rem, 901 px), where the sidebar switches between drawer and rail (Decision D4). Use `shell:` / `max-shell:` in classes and `@media (width >= theme(--breakpoint-shell))` or `(width < theme(--breakpoint-shell))` in a style block (with `@reference` to `main.css`); script uses `BELOW_SHELL_QUERY` from `utils/breakpoints.ts`. Never write 900 or 901. Container queries (`@container`) are preferred for card grids and are already used in 36 places.

## 6. Radius, elevation, z-index, borders

### 6.1 Radius

The corners are deliberately tight. Tailwind's names are remapped, so `rounded-lg` is 0.25 rem (4 px) here, not 8 px. Radius tokens are written in rem.

| Token | Value | Used for |
|---|---|---|
| `rounded-sm` / `--radius-sm` | 0.125 rem (2 px) | Badges, sidebar rows, small chips, inline marks |
| `rounded-md` / `--radius-md` | 0.1875 rem (3 px) | Buttons, inputs, popovers, menu items |
| `rounded-lg` / `--radius-lg` | 0.25 rem (4 px) | Every card and panel (one card radius, decided in D3), dialogs, the dock |
| `rounded-xl` / `--radius-xl` | 0.375 rem (6 px) | Large floating panels (graph legend sheet) |
| `rounded-full` | pill | Dots, progress tracks, avatars, the theme swatch check |

`--radius` (0.1875 rem) is the shadcn base value; don't use it directly. A card written in scoped CSS uses `border-radius: var(--radius-lg)`, never a px or rem literal. 8 px and 5 px corners are off-scale.

### 6.2 Elevation

| Token | Used for |
|---|---|
| none | Cards and panels: they separate by border, not shadow |
| `shadow-sm` | A raised control inside a card (toggle knob) |
| `shadow-popover` | Popovers, menus, tooltips, hover cards (menus and tooltips use `shadow-md`, which has the same value; audit T8) |
| `shadow-lg` | Dialogs, the mobile drawer, the docked player |
| glow `0 0 8px hsl(var(--primary) / 0.6)` | Live dots only |

### 6.3 Z-index

App-level layers are named in `main.css` (`:root`). Use `z-(--z-header)` in templates and `z-index: var(--z-header)` in CSS. Stacking inside one component (0 to 4) stays local and unnamed.

| Layer | Token | Value |
|---|---|---|
| Page reveal veil | `--z-veil` | 9 |
| Page loader | `--z-loader` | 10 |
| Sticky in-page bars (reading progress) | `--z-sticky` | 30 |
| Top bar | `--z-header` | 40 |
| Docked video player | `--z-dock` | 40 |
| Drawer scrim | `--z-scrim` | 45 |
| Mobile drawer | `--z-drawer` | 50 |
| Popovers, tooltips, menus, dialogs (`components/ui`) | `--z-overlay` | 50 |

The drawer must never sit above `--z-overlay`: overlays opened from inside it (the theme picker) are portalled to `<body>` and have to paint over it.

### 6.4 Borders

1 px `border-border` for dividers and surface edges; `border-border/50` for shell dividers; `border-input` for text fields and other form controls. Category and state accents are a 3 px inset bar (`box-shadow: inset 3px 0 0 <tint>`), not a thicker border.

## 7. Motion

| Token | Value | Use |
|---|---|---|
| `--duration-fast` / `duration-fast` | 120 ms | Hover colour, border and opacity changes |
| `--duration-base` / `duration-base` | 180 ms | Disclosure, fades, small moves |
| `--duration-slow` / `duration-slow` | 280 ms | Sidebar width, drawer, larger moves |
| `--ease-standard` / `ease-standard` | `cubic-bezier(0.4, 0, 0.2, 1)` | Default |
| `--ease-out` / `ease-out` | `cubic-bezier(0.16, 1, 0.3, 1)` | Things arriving |

- In templates use `duration-fast ease-standard`; these utilities read `--transition-duration-*`, which point at `--duration-*`.
- In scoped CSS use `var(--dur-fast)` / `var(--dur-base)` / `var(--dur-slow)` (the short aliases, already used about 85 times); `--duration-*` is the source they alias.
- One-off choreography (page loader, reveal-on-scroll, the UFO loader) may use its own timings, defined once in `main.css` or the component, never copied.
- Every animation and non-trivial transition has a `prefers-reduced-motion: reduce` branch. Only a live dot may pulse.

## 8. Iconography

Lucide only (`@lucide/vue`), imported per icon; category icons come from `CATEGORY_ICON` and `TIMELINE_ICON`. Sizes: `size-3` (12) in labels and badges, `size-3.5` in sidebar rows, `size-4` (16) in buttons (the Button default), `size-5` in icon-only top-bar buttons. Icons inherit `currentColor`. Inline `<svg>` is for illustrations and maps only (UFO loader, world map, graph). An icon-only button carries an `aria-label`.

## 9. Components

### 9.1 Primitives (`app/components/ui`, shadcn-vue)

These are deliberately customised away from upstream; the customisations are the brand and should be kept. Change them in the component's variant map, never with class piles at call sites.

| Component | House style | Variants in use |
|---|---|---|
| Button | Inter 13 px semibold uppercase, 0.04em tracking, 3 px corners, `h-10` (`sm` `h-9`, `lg` `h-11`, `icon` `size-10`) | `default` (one per view), `outline` (most actions), `ghost` (icon and toolbar buttons). `secondary`, `destructive` and `link` are defined but unused. |
| Badge | JetBrains Mono 11 px semibold uppercase, 2 px corners | `default` only for the page's category badge; `outline` for tags |
| Card | Border, `bg-card`, `--radius-lg` (0.25 rem) corners, no shadow, no built-in padding | Imported once; most cards are scoped-CSS components (audit W3) |
| Dialog, Popover, DropdownMenu, Tooltip, HoverCard, Command, Collapsible, Separator | Upstream structure, house radius and `shadow-popover` | |
| Input, Table, ScrollArea | Installed, not used (audit T1) | |

### 9.2 App composites

| Group | Components | Notes |
|---|---|---|
| Shell | `AppSidebar`, `AppSidebarTree`, `AppSidebarRail`, `AppTopBar`, `AppBrand`, `AppThemeSwitcher`, `AppCommandPalette`, `AppLoadingMark`, `AppUfoLoader` | |
| Entity links | `WikiEntityLink` (`variant="inline"` inside components), `ProseA` (prose links with hover preview) | All references to a vault page go through these. |
| MDC content kit | `components/content/Wiki*` | Documented in `docs/wiki-components.md`; new types go through `docs/component-proposals.md`. |
| Page parts | `WikiVideoHero`, `WikiTocRail`, `WikiReadingProgress`, `WikiVideoDock`, `WikiPersonGlance`, `WikiAnalysisStrip`, `Home*`, `VideoCard`, `AnalysisCard` | |

Missing composites (patterns built by hand three or more times): a page title, a section eyebrow heading, a toggle group for category filters, and a glass map-control button. See audit W2, W4 and W5.

## 10. Implementation rules

- **Tokens live in `app/app/assets/css/main.css` only.** Colour roles in the four theme blocks; Tailwind-facing tokens in `@theme inline` (colours) and `@theme` (fonts, radius, shadows, type, motion); CSS-only tokens (`--z-*`, `--dur-*`, heading roles, `--space-*`) in `:root`.
- **Adding a colour role:** add it to all four theme blocks, map it in `@theme inline`, use it as a utility.
- **Adding a variant:** extend the `cva` map in the component's `index.ts`; don't fork the component.
- **Banned in feature code:** colour literals and palette classes (section 3.5); font sizes, tracking, radius or z-index values that aren't tokens; `duration-[...]` and raw ms values outside documented choreography; static `style=` attributes; single-theme overrides of a semantic role.
- **No magic numbers** (Jaiden's rule for all code, Dec 23): a size, breakpoint, duration, weight, radius, z-index or colour that means something gets a named token or constant, and code uses the name. A literal is fine only for pure geometry that means nothing outside its line (a `calc()` offset, an SVG path) and then it gets a short comment. Existing literals are tracked in the audit and moved to tokens batch by batch.
- **Arbitrary values** (`w-[calc(...)]`, `max-h-[42%]`) are fine for layout geometry. For type, colour, radius, z-index and motion they need a comment saying why no token fits.

## 11. Decisions

All six were settled on Dec 23.

| # | Question | Options | Decision |
|---|---|---|---|
| D1 | 15 px text (14 uses) and 17 px (5) sat between roles | Round to the scale, or add a 15 px role | **Decided Dec 23 (Jaiden):** round. 15 px is now `text-base` / `var(--text-base)` (16 px), the one UI glyph at 15 px is `text-sm` (14), and 17 px is `text-lg` / `var(--text-lg)` (18). |
| D2 | Small uppercase mono labels: JetBrains Mono 600 was written about 70 times but not loaded, so it rendered 700 | Load mono 600, or write 700 | **Decided Dec 23 (Jaiden):** semibold. Mono 600 is loaded; uppercase labels written as bold now use semibold. Chakra Petch titles written as 800 still render 700. |
| D3 | Hand-built cards used 4 px (21 places) and 8 px (12) corners | One card radius, or add an 8 px panel radius | **Decided Dec 23 (Jaiden):** every card uses `--radius-lg`, 0.25 rem, and radius tokens are written in rem. |
| D4 | The shell breakpoint (900/901 px) wasn't a Tailwind breakpoint | Name it, or leave raw media queries | **Decided Dec 23 (Jaiden):** named. `--breakpoint-shell: 56.3125rem` in `@theme`, `theme(--breakpoint-shell)` in style blocks, `BELOW_SHELL_QUERY` in script. |
| D5 | Raw `--slate-*` and `--green-*` scales were defined and unused | Delete, or wire the themes to them | **Decided Dec 23 (Jaiden):** deleted. |
| D6 | The themes were copied from an outside `ds/tokens.css` kit that isn't in the repo | Add the kit, or make `main.css` the source | **Decided Dec 23:** `main.css` is the source of every token from now on; the kit is retired. |

## 12. What this standard changes

- Names app-level z-index layers (`--z-*`) and moves the mobile drawer from 60 to 50, under the overlay layer (done in this PR).
- Makes `duration-fast` / `duration-base` / `duration-slow` real utilities (done in this PR).
- Removes the two light-theme-only category badge overrides; the light `--primary` token already handles contrast (done in this PR).
- Adds three type roles, `text-ui`, `text-label` and `text-micro`, and asks new code to use them (tokens added in this PR; migration is audit batch 2).
- Loads JetBrains Mono 600 and moves the small uppercase labels to semibold (D2, done in this PR).
- Puts all 12 hand-built 8 px cards on `--radius-lg` (0.25 rem) and writes the radius tokens in rem (D3, done in this PR).
- Rounds the in-between 15 px and 17 px text to 16 px and 18 px (D1), names the shell breakpoint (D4), deletes the unused raw colour scales (D5) and makes `main.css` the only token source (D6), all done in this PR.
- Sets one tracking scale for uppercase text, a card radius, three page widths, and the no-magic-numbers rule.

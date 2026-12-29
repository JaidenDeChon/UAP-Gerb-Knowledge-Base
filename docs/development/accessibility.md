# Accessibility standard

The web app (`app/`) targets **WCAG 2.2 Level AA**. This document is the house version of that target: what the app already does, cleaned up into rules, so every page and component behaves the same way. The PR accessibility audit judges changes against it, and `app/tests/a11y/` enforces the parts a test can check.

Visual design lives elsewhere. This standard constrains visuals only where AA does: contrast, focus visibility, target size and motion.

When a rule here and the WCAG checklist disagree, follow this document, unless following it would leave a real barrier. Then fix the barrier and update this document in the same PR.

## Contents

1. [How it's enforced](#how-its-enforced)
2. [The stack](#the-stack)
3. [Page structure](#page-structure)
4. [Links and buttons](#links-and-buttons)
5. [Names, icons and images](#names-icons-and-images)
6. [Focus](#focus)
7. [Keyboard](#keyboard)
8. [Overlays and drawers](#overlays-and-drawers)
9. [Pointer and touch](#pointer-and-touch)
10. [Search, filters and toggles](#search-filters-and-toggles)
11. [Status and live regions](#status-and-live-regions)
12. [Colour and contrast](#colour-and-contrast)
13. [Motion](#motion)
14. [Maps, graphs and other visualisations](#maps-graphs-and-other-visualisations)
15. [Media](#media)
16. [Writing vault content](#writing-vault-content)
17. [Manual checks](#manual-checks)
18. [Known gaps](#known-gaps)

## How it's enforced

| Layer | What it covers |
|---|---|
| `app/tests/a11y/contrast.test.ts` | Every token pair in [Colour and contrast](#colour-and-contrast), in all four themes. Runs with `npm test`. |
| `app/tests/a11y/markup.test.ts` | Click handlers on non-controls, new-tab links, unhidden Lucide icons, `<img>` without `alt`, `role="application"`, positive `tabindex`, `outline-none`, dimmed muted text, and a title and `h1` on every page. Runs with `npm test`. |
| PR audit (`accessibility-audit` in PR-audits-and-workflows) | Everything else in this document, on the lines a PR changes. It skips what the two tests already fail on. |
| [Manual checks](#manual-checks) | Screen reader, zoom, forced colours and reduced motion, before a release that changes layout or interaction. |

Sections that a test enforces say so with **(tested)**.

## The stack

- **Nuxt 4, Vue 3, Tailwind v4.** Theme tokens live in `app/app/assets/css/main.css`.
- **shadcn-vue on reka-ui** for dialogs, popovers, hover cards, tooltips, menus, collapsibles and the command palette. Reka brings roles, focus trapping, focus return, Escape and arrow keys. Use the primitive rather than building a widget, and don't re-implement what it already does.
- **`@lucide/vue` icons.** These are not hidden from assistive tech by default. See [Names, icons and images](#names-icons-and-images).
- **Canvas and WebGL views** (Pixi site map, globe.gl) and large SVGs (maps, local graph). See [Maps, graphs and other visualisations](#maps-graphs-and-other-visualisations).

## Page structure

**Language.** `<html lang="en">` is set in `nuxt.config.ts`. Don't remove it.

**Titles (tested).** Every page in `app/pages/` calls `useHead({ title })`. `app.vue` adds " · UAPGDB" through `titleTemplate`. `error.vue` sets its own title, because it renders outside `app.vue`. Set the same text with `usePageTitle()` so the top bar echoes it.

**One `h1` per page (tested).**

- The page owns it: the article title, or the page name on index pages.
- On a feature video page, `WikiVideoHero` renders the `h1`.
- A page that is visually all canvas, such as `/map`, still gets one: `<h1 class="sr-only">`.
- The top bar's title only echoes the page title. It is a `<span>`, never a heading.

**Heading order.** Never skip a level going down. Visual size comes from classes; the level comes from the structure.

- A wiki article is: `h1` title, markdown `##` as `h2`, `###` as `h3`.
- Kit components that render their own headings and are placed under a `##` use **`h3`** (Roster, Record, Compare cards, Timeline chapters). Never hard-code `h4`.
- Previews and popovers don't add headings. The link preview's title is a `<p>`, so the page outline doesn't change while a preview is open.
- A heading that carries decorative CSS content (the feature pages' "01", "02" chapter numbers) gives it empty alt text: `content: counter(chapter) / '';`.

**Landmarks.** The layout provides them; components shouldn't add more.

| Landmark | Where | Name |
|---|---|---|
| Skip link | First focusable element in `layouts/default.vue`; targets `#main-content` | "Skip to content" |
| `header` (banner) | `AppTopBar` | none needed |
| `aside` | `AppSidebar` | "Sidebar" |
| `nav` | Sidebar tree, and the rail's icon column | "Site" |
| `main#main-content` | `layouts/default.vue`, `tabindex="-1"` so the skip link can focus it | none needed |
| `nav` | Wiki page breadcrumb | "Breadcrumb" |
| `nav` | `WikiTocRail` | "On this page" |

- Don't wrap small blocks in a named `section` or `aside`. A named `<section>` is a region landmark, so it's for real page sections only: the home page's sections, `/world`'s hero and rail, the pinned card on `/map`.
- Callouts are `role="note"`, not `aside`.
- Timeline chapters and the analysis strip are plain containers.
- **Never use `role="application"` (tested).** It turns off a screen reader's reading mode for everything inside, real HTML included.

**Lists and tables.**

- Use list markup for lists and `<table>` with `<th scope>` for tables.
- Every table needs a name: a `<caption>`, `aria-labelledby` pointing at a visible caption, or `aria-label` ("Key facts", "Comparison: A, B and C").
- An empty corner header gets sr-only text ("Attribute").
- A list styled with `list-style: none` that must still read as a list gets `role="list"`, because Safari drops the semantics otherwise.
- Layout tables use `role="presentation"`. If the layout carries structure, such as the org chart's reporting lines, restore it with explicit roles: rows `role="list"` named "Under <name>", cells `role="listitem"`, connector rows `aria-hidden="true"`.

## Links and buttons

**Native elements (tested).**

- Navigation is a link (`NuxtLink` or `<a href>`). An action is a `<button type="button">` or the `Button` component.
- No `@click` on `div`, `span`, `li`, `svg` or similar. The test allows three exceptions:
  - the element is `aria-hidden="true"` because it duplicates another control, like the drawer scrim;
  - the element has an ARIA widget role whose owner handles the keyboard, like a listbox option driven by `aria-activedescendant`;
  - the line before it carries an `<!-- a11y-pointer-only: … -->` comment that names the keyboard path, like map pins mirrored by the legend.
- `error.vue`'s button stays a button, because it clears the error state as well as navigating.

**Current location.**

- A sidebar or rail link to the current page has `aria-current="page"`.
- The table of contents marks the section in view with `aria-current="location"`.
- Being current is never shown by colour alone: the app uses a bar, weight or background as well.

**New tabs (tested).** A link with `target="_blank"` contains `<span class="sr-only"> (opens in a new tab)</span>`. Keep an arrow icon as the visual cue, `aria-hidden`.

**Prose links.**

- Markdown links (`ProseA`) are underlined at rest: `underline decoration-primary/40`, which becomes solid on hover. In the dark, dim and sepia themes `--primary` is under 3:1 against body text, so colour alone can't mark a link (1.4.1).
- Don't put opacity on link hover states.
- Entity chips are bordered and carry an icon, so they don't need the underline. The inline variant underlines in `--foreground` at 45%.

**Link text.**

- Make links make sense out of context.
- If the same visible text repeats ("Read the analysis", "Open mini-player"), add sr-only context: `<span class="sr-only">: {{ title }}</span>`.
- Avoid two links to the same place in one card. If a card is one big link, keep its accessible name short: the title first.

## Names, icons and images

**Icon-only controls.**

- Every icon-only button or link has an `aria-label` that says what it does ("Close the mini-player", "Zoom in").
- A control that toggles has either a fixed name plus `aria-pressed`, or a name that changes with its state ("Minimise…" / "Restore…"). **Never both**, or a screen reader hears "Exit full screen, pressed".

**Label in name (2.5.3).** When a control shows text, its accessible name starts with or contains that text.

- Don't replace visible text with an unrelated `aria-label`. The theme switcher reads "Color theme: Sepia", not "Change the color theme".
- The timeline filter button's name is its visible "12 / 40", with sr-only words around it.

**Decorative icons and glyphs (tested).**

- Every Lucide icon, and every `<component :is>` icon, carries `aria-hidden="true"`, unless it is the only content of a control without a name. Then name the control, not the icon.
- Decorative glyphs that a screen reader would speak go in `<span aria-hidden="true">`: `//` section marks, `·` separators, `→`, `›`, `+3`.
- When the glyph carries meaning, give an sr-only version: `+3` gets "more tags"; `→` in a time range becomes the word "to".
- CSS separators use empty alt text: `content: '•' / '';`.
- Where a visible shorthand and a spoken version differ (map routes "1 → 2" and "Route: A, then B"), hide the shorthand and keep the spoken version in sr-only text.

**Images (tested).**

- Every `<img>` has `alt`.
- A thumbnail or portrait beside visible text that already names it uses `alt=""`: cards, roster entries, most-referenced entries.
- A standalone portrait uses `portraitAlt()`.
- Information kept only in a `title` attribute (photo credits, hints) must be repeated somewhere visible or in sr-only text if anyone needs it. `title` is hover-only and isn't used as a name.

**Unique ids.** Ids used by `aria-labelledby`, `aria-describedby` or `aria-controls` come from `useId()`, because components can appear more than once on a page. Fixed strings collide.

## Focus

**One ring.**

- `main.css` draws the focus ring for every element in `@layer base`: `:focus-visible { outline: 2px solid transparent; outline-offset: 2px; box-shadow: <ring> }`.
- The transparent outline keeps focus visible in forced-colors mode (Windows High Contrast), which removes box-shadows.
- `--ring` reaches 3:1 against every surface in all four themes **(tested)**.

**Don't defeat it.**

- **(tested)** Use `outline-hidden`, never `outline-none`. `outline-none` removes the forced-colors fallback.
- A focusable element must not carry a Tailwind `shadow-*` or `ring-*` utility, or a scoped `box-shadow`, unless it has its own `:focus-visible` style. Utilities beat the base layer and silently erase the ring.
  - Use `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring` or a scoped `:focus-visible { outline: … }`, as the theme tiles and custom buttons do.
- Inside a container with `overflow: hidden` or `auto` that clips the outer ring (the dock bar, the TOC rail, scrollers), use an inset ring: `box-shadow: inset 0 0 0 2px hsl(var(--ring))`.

**Exception.** The command palette's input is the only field in its dialog and always holds focus; the caret marks it. That is why it has `focus-visible:shadow-none`.

**No positive `tabindex` (tested).**

- Use `0` to make a non-control focusable (scroll regions, the dock bar).
- Use `-1` for programmatic focus targets (`main`, a pinned card's heading).

**Focus never drops to `<body>`.** When the focused control unmounts, move focus somewhere sensible in the same tick:

| Situation | Where focus goes |
|---|---|
| Closing the video dock | The control that opened it, else `main` (`useVideoDock`) |
| "Clear filters" on `/analyses` | The first filter control |
| A pin change on `/map` (Back, Close, picking a neighbour) | The new card's heading, or the search box when the card closes |
| Closing the mobile drawer by hand | The menu button |

Reka dialogs already return focus to their trigger; don't override that without a reason in a comment.

**Focus not obscured (2.4.11).** Sticky and floating UI must not cover the focused element.

- `html { scroll-padding-top: 3.5rem }` clears the top bar.
- While the timeline chronometer is pinned, it raises `scroll-padding-top` by its own height. Links inside the timeline use the same `scroll-margin-top` as its entries.
- While the video dock is open, it sets `scroll-padding-bottom` to its height plus 16px. On phones it also pads `main`.
- Any new sticky or floating element does the same, and clears it on unmount.

## Keyboard

- Everything a pointer can do, a keyboard can do. Hover-only content also opens on focus: hover cards on links, the map legend's highlight, the site map's category spotlight.
- **Scrollable regions.** A container that scrolls (`overflow: auto`) and may hold no focusable content gets `tabindex="0" role="region" :aria-label="…"`, so keyboard users can scroll it. This covers wide figures, comparison tables, diagram viewports, PDF and transcript scrollers. Name it after its content, plus "scrolls sideways" where that helps.
- **Single-key shortcuts (2.1.4)** only work while focus is inside their widget. For example, `/` focuses the site-map search only from within the map. App-wide shortcuts need a modifier (⌘K / Ctrl+K for search).
- Custom keyboard handling is documented in the control's name or description. The dock bar says "Arrow keys move it, plus and minus resize it".
- Use reka's primitives for composite widgets (listbox, menu, tabs). Don't use `role="radiogroup"` or `role="tablist"` unless you also implement their arrow keys and roving tabindex. Plain toggle buttons with `aria-pressed` are the default (see [Search, filters and toggles](#search-filters-and-toggles)).

## Overlays and drawers

**Dialogs, sheets, popovers, menus:** use the shadcn-vue/reka primitives.

- A dialog always has a `DialogTitle`, and a `DialogDescription` (sr-only is fine).
- The command palette passes a real title ("Search entries") and description, not the component's defaults.
- A dialog that opts out of auto-focus (`@open-auto-focus.prevent`) must focus something itself and say why in a comment.
- Close buttons are at least 24×24 and named "Close".

**Mobile drawer** (sidebar below the shell breakpoint, `--breakpoint-shell`):

- Closed, it is `inert`, because it is off-canvas.
- Open, the page beside it is `inert` and focus moves to its first link.
- Escape closes it, and so does its own close button. Phones have no Escape key, and the menu button is inert while the drawer is open.
- Closing it by hand returns focus to the menu button.
- The scrim's click is a pointer convenience, so it is `aria-hidden`.
- The menu button has `aria-controls="site-sidebar"` and `aria-expanded`.

**Floating panels** (video dock, site-map cards) aren't modal. They:

- never trap focus;
- keep focus clear of what they cover (see [Focus](#focus));
- are named regions or groups when they hold several controls.

## Pointer and touch

**Target size (2.5.8).** Interactive targets are at least **24×24 CSS px**, or spaced so a 24px circle on each doesn't overlap another target. Grow the hit area with padding or a `::after` inset rather than changing the visual size. The info "i" trigger is 18px with a 24px hit area. Phone-width controls in documents and dialogs use 44px, and that's the house preference wherever there's room.

**Drag alternatives (2.5.7).** Anything done by dragging also works with single clicks or taps:

- the dock: "Move to the next corner" button, and keyboard resize;
- the chronometer: click to jump;
- maps and graphs: zoom buttons and Fit / Reset.

**Touch.** Don't rely on `pointermove` to know what a tap hit. A tap fires no move, so compute the target from the click event itself (see `WorldContinentMap`'s `nearestDot`).

**Instructions** don't depend on the pointer alone. Write "Pick a linked page below", not "Click a node". Or offer the keyboard path in the same sentence: "…or pick it from the Places list".

## Search, filters and toggles

**Labels.**

- Every input has a programmatic label: a `<label>`, or `aria-label` when the visual design has none. A placeholder is not a label.
- Text-field borders use `--input`, which meets 3:1 **(tested)**. `--border` only separates surfaces.

**Search with suggestions.**

- Use the command palette (reka Listbox), or the ARIA combobox pattern as on `/map`:
  - the input has `role="combobox"`, `aria-autocomplete="list"`, `aria-expanded`, `aria-controls` and `aria-activedescendant`;
  - results are `role="listbox"` with `role="option"` items and `aria-selected`.
- Options select on `@click`, never on `mousedown` alone, or a screen reader's activation does nothing. `@mousedown.prevent` only keeps focus in the input.
- The result count, or "no match", is announced (see [Status and live regions](#status-and-live-regions)).

**Filter and toggle buttons.**

- Use a `role="group"` with an `aria-label` ("Filter records", "Show places as"), containing buttons with `aria-pressed`. The button's name stays fixed.
- The pressed state needs a cue besides colour (1.4.1). The house pattern, from the timeline chips: `primary/0.1` wash, weight 800, underline.
- **Show more / fewer** buttons carry `aria-expanded` and `aria-controls` (the list's `useId()`). The new count is announced.
- **Switches** (`role="switch"`) show the off state with a 3:1 boundary: an outlined track and a solid knob, not `bg-input` on a card.

## Status and live regions

- **Always mounted.** A live region (`aria-live="polite"` or `role="status"`) is in the DOM before its text changes. Mount it outside any `v-if` and change only its text. A region inserted together with its text is often not announced.
- **What gets announced:**
  - filter results: "Showing 12 of 40 entries", "3 of 12 analyses shown";
  - search results: "5 matching pages", "No entries match your search.";
  - selections made on a map or globe: "Selected Roswell";
  - the dock opening: "Playing X in the mini-player";
  - async status: "Loading recent videos", "Loading preview", zoom level, export result.
- **Errors** use `role="alert"`, or the text in `--foreground` with a destructive icon. Never `--destructive` text, which is under 4.5:1 in dark and dim.
- **Loading.**
  - The page loader is `aria-hidden`; the layout's sr-only `role="status"` says "Loading…".
  - Skeletons are `aria-hidden` and come with an sr-only status.
  - Busy regions set `aria-busy`.
- **Route changes** are announced by `<NuxtRouteAnnouncer>` in `app.vue`. Keep it.

## Colour and contrast

All colour comes from the theme tokens in `main.css`. Each theme (light, dark, dim, sepia) defines the same set. The test computes these pairs from the file **(tested)**. Change a token, and the test tells you whether it still passes.

**Text, 4.5:1 (1.4.3):**

- `--foreground` on `--background`; `--card-foreground` on `--card`; `--popover-foreground` on `--popover`;
- `--muted-foreground` on `--background`, `--card`, `--popover`, `--muted`, `--accent` and `--secondary`, and on `--muted` tints up to 60%;
- `--primary` on `--background` and `--card`, and on its own 10% tint;
- `--primary-foreground` on `--primary`; `--secondary-foreground` on `--secondary`; `--accent-foreground` on `--accent`;
- `--destructive-foreground` on `--destructive`.

**Non-text, 3:1 (1.4.11):**

- `--ring` on `--background`, `--card` and `--popover`;
- `--input` on `--background` and `--card`.

Selected values after this standard's token changes:

| Pair | Light | Dark | Dim | Sepia |
|---|---|---|---|---|
| foreground / background | 19.99 | 18.93 | 13.91 | 11.89 |
| muted-foreground / background | 5.27 | 7.86 | 6.56 | 5.35 |
| muted-foreground / muted | 4.81 | 5.99 | 4.87 | 4.70 |
| primary / background | 5.18 | 8.68 | 7.49 | 5.25 |
| primary-foreground / primary | 4.72 | 6.55 | 7.24 | 5.46 |
| ring / background | 3.29 | 6.90 | 4.99 | 5.25 |
| input / background | 3.10 | 3.19 | 3.45 | 3.15 |

**Rules that a token test can't see:**

- **No dimmed text.** Don't lower text contrast with opacity: `opacity-*`, `text-muted-foreground/70`, `foreground/60` on small text. `--muted-foreground` is already the floor. `text-muted-foreground/<n>` is banned **(tested)**. Decorative separators may be dimmed if they're `aria-hidden` and the text around them carries the meaning.
- **Category tints are never text.**
  - The `--graph-cat-*` colours go on dots, icons, spines, borders and canvas nodes. Concepts and videos fall under 3:1 and several others under 4.5:1 in light and sepia.
  - Labels next to them are `--foreground`, including the site map's canvas titles.
  - Category-tinted surfaces sit on an opaque `--card` base, and text on them stays `--foreground`.
- **`--destructive` is a fill, not a text colour.** Use it behind `--destructive-foreground` or on an icon beside foreground text.
- **Text over imagery or canvas needs an opaque backdrop.**
  - The video hero's panel stays solid under the whole text column and fades only past it.
  - Panels over the site map use `bg-background/90`, and name plates `/85`.
  - SVG map labels get a halo (`stroke: var(--map-water); paint-order: stroke`).
- **Hover and selected states keep contrast.** A hovered or selected row with a tint keeps its text in a token that passes on that tint. Prefer changing the border or adding a wash over recolouring the text.
- **Colour is never the only signal (1.4.1):** links are underlined; pressed filters have weight and an underline; hidden legend rows are struck through with a hollow dot; current pages have a bar.

## Motion

- **Reduced motion is honoured everywhere.** Any transition of position, scale or blur, any animation and any smooth scroll sits behind `@media (prefers-reduced-motion: reduce)` or Tailwind's `motion-safe:`/`motion-reduce:`.
  - Smooth `scrollTo` and `scrollIntoView` check `matchMedia('(prefers-reduced-motion: reduce)')`.
  - Fades of opacity alone are fine.
- **UI primitives** (dialogs, popovers, hover cards, tooltips, menus) are covered by one rule in `main.css` that drops `tw-animate-css`'s enter and exit animations under reduced motion.
- **Moving content (2.2.2).** Anything that moves on its own for more than 5 seconds has a pause, or stops by itself:
  - the globe has a Pause motion toggle, which also stops its rings;
  - the site map's pin pulses stop 5 seconds after a pin;
  - the live dot pulses only while a video is actually playing.
  - Under reduced motion, none of these run at all.
- Spinners use `motion-safe:animate-spin`, and skeletons `motion-safe:animate-pulse`.

## Maps, graphs and other visualisations

A canvas or a large SVG can't be read or operated by assistive tech on its own. Each one gets:

1. **A name and a summary.** The SVG or `<canvas>` is `role="img"` with an `aria-label` that says what it shows and where the accessible version is. For example: "Globe with 42 places. Every place is also in the Places list."
2. **An equivalent HTML path** to the same information and actions:

   | View | Equivalent path |
   |---|---|
   | Wiki maps | The legend: links and cues for every pin |
   | Globe and continent maps | The Places list |
   | Local graph | The linked-entries lists at the end of the article |
   | Site map | Its search combobox and the pinned card's neighbour buttons, plus the sidebar tree and ⌘K search |

3. **Duplicates hidden.** HTML overlays that only repeat what the canvas draws (name plates, hover panels, tooltips) are `aria-hidden="true"`.
4. **Real controls** for zoom, fit, reset and pause. They are labelled buttons of at least 24px, never wheel or gesture alone.
5. **Non-focusable marks.** Pins and nodes aren't focusable when the equivalent path covers them. Mark their click handlers `a11y-pointer-only` (see [Links and buttons](#links-and-buttons)).

## Media

- **YouTube iframes** get a `title`: "YouTube video: <title>". `WikiVideoDock` sets it from the player's `getIframe()`.
- **The video dock:**
  - its title bar is a named group;
  - its buttons are named and 24px;
  - minimise exposes `aria-expanded`;
  - opening it is announced, and closing it returns focus.
- **Cue buttons** say what they do and where: "Play the video from 16:27 (entry title)". The name contains the visible time.
- **Transcripts** are text, so search and screen readers reach them. Editorial marks stay in square brackets.

## Writing vault content

These rules apply to the Obsidian notes in `UAP Gerb Knowledge Base/` that the site renders.

- **Headings.** The note title is the page's `h1`, so start sections at `##`, then `###`. Don't jump from `##` to `####`.
- **Links.** Use descriptive link text, not "here" or bare URLs. Wikilinks use the entry's name.
- **Images and figures** need alt text that says what the image shows. A purely decorative image gets empty alt text. Figure captions don't replace alt text.
- **Tables** have a header row.
- **Callouts** (`> [!type]`) have a title that makes sense on its own. The type is spoken before it ("Warning: …").
- **Kit components.** Give the caption or kicker a meaningful text, because it becomes the block's accessible name.

## Manual checks

Run these before merging anything that changes layout, navigation or a custom widget:

1. **Keyboard only.** Tab from the address bar:
   - the skip link appears first and works;
   - every control is reachable and shows a ring;
   - nothing focused hides under the top bar, the chronometer or the dock;
   - Escape closes overlays, and focus returns.
2. **Screen reader.** Use VoiceOver + Safari or NVDA + Firefox, on the home page, one article, one feature video page, `/map` and `/world`. Check headings, landmarks, button names, filter announcements and the map search.
3. **Zoom and reflow.** At 200%, and at 320px wide (400%), nothing needs two-way scrolling except maps, tables and diagrams, which scroll in their own regions.
4. **Forced colours.** Windows High Contrast, or Chrome DevTools' "Emulate forced-colors": focus is still visible, and switches and pressed states still read.
5. **Reduced motion.** With the OS setting on, nothing slides, zooms, spins or auto-rotates.
6. **All four themes.** Spot-check any new colour pairing in light, dark, dim and sepia.

## Known gaps

These are accepted for now and tracked here so they aren't rediscovered as new findings:

- **The site map's canvas** isn't navigable node by node. Its search and pinned card, the sidebar tree and ⌘K search give the same reach.
- **The local graph's wheel zoom** captures the wheel over inline article maps. This is a usability nuisance, not a WCAG failure.
- **Truncated titles in link lists** show their full text only in `title`.
- **PDF text layer reading order** depends on pdf.js and hasn't been verified with a screen reader.
- **The org chart's list roles inside a presentation table** should be confirmed with VoiceOver and NVDA.

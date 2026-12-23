## Hand-taken before and after pairs

These are the changes in this PR the **UI screenshots** check doesn't capture. Before: the live site; after: this PR's deploy preview; 21 and 22 December 2026, light theme. Each pair is the same page, size, state and crop.

### Category badge on a video page, zoomed 3×
Dark text on green becomes white. The check counted this under its 300-pixel noise cutoff, so it listed the video page as looking the same.

| Before | After |
|---|---|
| <img src="https://github.com/JaidenDeChon/UAP-Gerb-Knowledge-Base/blob/e440264289b603a1dbde58e80d1b452a1bfceb25/docs/design/audits/screenshots/2026-12-20/category-badge-before.png?raw=true" width="420" alt="Video page badge before"> | <img src="https://github.com/JaidenDeChon/UAP-Gerb-Knowledge-Base/blob/e440264289b603a1dbde58e80d1b452a1bfceb25/docs/design/audits/screenshots/2026-12-20/category-badge-after.png?raw=true" width="420" alt="Video page badge after"> |

### Category badge on an entry page, zoomed 3×
Pure white text becomes the theme's near-white, so it is barely visible.

| Before | After |
|---|---|
| <img src="https://github.com/JaidenDeChon/UAP-Gerb-Knowledge-Base/blob/e440264289b603a1dbde58e80d1b452a1bfceb25/docs/design/audits/screenshots/2026-12-20/entry-badge-before.png?raw=true" width="420" alt="Entry page badge before"> | <img src="https://github.com/JaidenDeChon/UAP-Gerb-Knowledge-Base/blob/e440264289b603a1dbde58e80d1b452a1bfceb25/docs/design/audits/screenshots/2026-12-20/entry-badge-after.png?raw=true" width="420" alt="Entry page badge after"> |

### Top bar, reading progress bar and video mini-player
Video page, mini-player open, scrolled down, 1280 px wide; the sidebar is cropped off because the live site's entry counts lag behind main. These now use the z-index tokens with their old values, so they render the same: the top bar, progress bar and mini-player frame match pixel for pixel.

| Before | After |
|---|---|
| <img src="https://github.com/JaidenDeChon/UAP-Gerb-Knowledge-Base/blob/e440264289b603a1dbde58e80d1b452a1bfceb25/docs/design/audits/screenshots/2026-12-20/top-bar-progress-dock-before.png?raw=true" width="420" alt="Top bar, progress bar and mini-player before"> | <img src="https://github.com/JaidenDeChon/UAP-Gerb-Knowledge-Base/blob/e440264289b603a1dbde58e80d1b452a1bfceb25/docs/design/audits/screenshots/2026-12-20/top-bar-progress-dock-after.png?raw=true" width="420" alt="Top bar, progress bar and mini-player after"> |

### Page loader
The loader and its veil use the z-index tokens with their old values, so they render the same.

| Before | After |
|---|---|
| <img src="https://github.com/JaidenDeChon/UAP-Gerb-Knowledge-Base/blob/e440264289b603a1dbde58e80d1b452a1bfceb25/docs/design/audits/screenshots/2026-12-20/loader-before.png?raw=true" width="420" alt="Page loader before"> | <img src="https://github.com/JaidenDeChon/UAP-Gerb-Knowledge-Base/blob/e440264289b603a1dbde58e80d1b452a1bfceb25/docs/design/audits/screenshots/2026-12-20/loader-after.png?raw=true" width="420" alt="Page loader after"> |

<!-- pr44-hand-pairs -->

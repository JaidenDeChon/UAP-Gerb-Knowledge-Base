/**
 * The shell breakpoint, the one width where the sidebar switches between the
 * mobile drawer and the desktop rail. CSS uses the same value as the
 * `--breakpoint-shell` theme token (`shell:` / `max-shell:` in Tailwind,
 * `theme(--breakpoint-shell)` in a style block). Keep the two in step.
 */
export const SHELL_BREAKPOINT_REM = 56.3125 // 901px at the default 16px root

/** Media query for widths under the shell breakpoint: the mobile shell. */
export const BELOW_SHELL_QUERY = `(width < ${SHELL_BREAKPOINT_REM}rem)`

export interface DockRect { x: number, y: number, w: number, h: number }

const MIN_W = 240
const RATIO = 16 / 9
const STORAGE_KEY = 'ufo:dock'

export const DEFAULT_RECT: DockRect = { x: 24, y: 24, w: 384, h: Math.round(384 / RATIO) }

/**
 * Where a dock with no remembered geometry first opens: the bottom-right
 * corner, clear of the sidebar, the top bar and — on a video page — the
 * timeline's chronometer pinned at the top of the article. Pure, so it is
 * unit-tested beside `clampRect`.
 */
export function defaultRect(vw: number, vh: number): DockRect {
  const { w, h } = DEFAULT_RECT
  return clampRect({ x: vw - w - 24, y: vh - h - 24, w, h }, vw, vh)
}

/**
 * Force a rect fully inside a viewport, preserving 16:9.
 *
 * Geometry is persisted across sessions, so a rect saved on a large display can
 * come back on a small one — without this the dock would open offscreen and be
 * unreachable. Pure, so it is unit-tested without a DOM.
 *
 * Fully-inside is the contract and wins unconditionally: the 240px minimum
 * width is a preference, not a hard floor. When the viewport genuinely can't
 * fit 240px, the rect shrinks below it rather than overflowing. A degenerate
 * viewport (non-finite, zero, or negative width/height — reachable if this
 * runs while the layout is hidden or backgrounded) returns the minimum-size
 * rect at the origin rather than collapsing to 0x0, which would persist as
 * its own unreachable trap; `hydrate()` re-clamps once a real viewport exists.
 */
export function clampRect(rect: DockRect, vw: number, vh: number, chrome = 0): DockRect {
  if (!Number.isFinite(vw) || !Number.isFinite(vh) || vw <= 0 || vh <= 0) {
    return { x: 0, y: 0, w: MIN_W, h: Math.round(MIN_W / RATIO) }
  }

  // `rect.h` is the 16:9 video; the dock also stacks `chrome` px of title bar
  // above it, and the whole dock is what has to fit. Leaving it out sat the
  // dock a title bar's height too low, with its resize grip off the bottom.
  const bar = Number.isFinite(chrome) && chrome > 0 ? Math.min(chrome, vh) : 0
  const room = vh - bar

  // Fit width first, preferring the minimum width but never exceeding the viewport.
  let w = Math.min(vw, Math.max(MIN_W, rect.w))
  let h = Math.round(w / RATIO)

  // If the width-derived height overflows, bind on height instead and re-derive width.
  if (h > room) {
    h = Math.max(0, room)
    w = Math.min(vw, Math.round(h * RATIO))
  }

  const x = Math.max(0, Math.min(rect.x, Math.max(0, vw - w)))
  const y = Math.max(0, Math.min(rect.y, Math.max(0, room - h)))
  return { x, y, w, h }
}

function readStored(): Partial<DockRect> & { minimised?: boolean } {
  if (import.meta.server) return {}
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : {}
  }
  catch {
    // Private mode, blocked site data, or corrupt JSON — defaults are fine.
    return {}
  }
}

export function persistDock(rect: DockRect, minimised: boolean): void {
  if (import.meta.server) return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...rect, minimised }))
  }
  catch {
    // Non-fatal: the dock simply won't remember where it was.
  }
}

/**
 * Whatever had focus when the dock was opened (a cue, a play button). Closing
 * the dock unmounts the control that had focus, so focus goes back here
 * instead of falling to <body>. A plain variable, not useState: DOM nodes
 * aren't serialisable and only ever exist on the client.
 */
let opener: HTMLElement | null = null

/** Root class of WikiVideoDock, used to tell whether focus is inside it. */
const DOCK_SELECTOR = '.ufo-dock'

function returnFocus(): void {
  const target = opener?.isConnected ? opener : null
  opener = null
  if (target) {
    target.focus()
    return
  }
  // The opener went away (navigation, re-render): land on <main> instead,
  // focusable just for this one move.
  const main = document.querySelector('main')
  if (!main) return
  if (!main.hasAttribute('tabindex')) {
    main.setAttribute('tabindex', '-1')
    main.addEventListener('blur', () => main.removeAttribute('tabindex'), { once: true })
  }
  main.focus()
}

/**
 * The app-global video dock. Mounted once in the default layout, so playback
 * survives navigation between wiki notes.
 */
export function useVideoDock() {
  const videoId = useState<string | null>('dock:video', () => null)
  const title = useState<string>('dock:title', () => '')
  const visible = useState<boolean>('dock:visible', () => false)
  const minimised = useState<boolean>('dock:minimised', () => false)
  const rect = useState<DockRect>('dock:rect', () => ({ ...DEFAULT_RECT }))

  /** Set by cues, consumed by the player once the IFrame API is ready. Last wins. */
  const pendingSeek = useState<number | null>('dock:seek', () => null)

  /**
   * Playback position (seconds) and whether the player is currently playing.
   * Written only by `WikiVideoDock` (from the IFrame API's state-change event
   * plus a 1s poll while playing); read by anything that wants to follow the
   * video — e.g. the timeline's "now discussing" marker. Never persisted.
   */
  const currentTime = useState<number>('dock:time', () => 0)
  const playing = useState<boolean>('dock:playing', () => false)

  /** Restore geometry from localStorage, clamped to the current viewport. */
  function hydrate(): void {
    const stored = readStored()
    const remembered = typeof stored.x === 'number' && typeof stored.y === 'number'
    const merged = remembered
      ? { ...DEFAULT_RECT, ...stored }
      : { ...defaultRect(window.innerWidth, window.innerHeight), ...stored }
    rect.value = clampRect(merged, window.innerWidth, window.innerHeight)
    if (typeof stored.minimised === 'boolean') minimised.value = stored.minimised
  }

  function open(opts: { videoId: string, title?: string, at?: number }): void {
    if (import.meta.client) {
      const active = document.activeElement
      // Switching video from inside the dock keeps the original opener.
      if (active instanceof HTMLElement && active !== document.body && !active.closest(DOCK_SELECTOR)) {
        opener = active
      }
    }
    videoId.value = opts.videoId
    if (opts.title) title.value = opts.title
    visible.value = true
    minimised.value = false
    if (typeof opts.at === 'number') pendingSeek.value = opts.at
  }

  function close(): void {
    // Only pull focus back if it was in the dock, which is about to unmount.
    const hadFocus = import.meta.client && !!document.activeElement?.closest(DOCK_SELECTOR)
    visible.value = false
    videoId.value = null
    pendingSeek.value = null
    currentTime.value = 0
    playing.value = false
    if (hadFocus) nextTick(returnFocus)
    else opener = null
  }

  function toggleMinimise(): void {
    minimised.value = !minimised.value
    persistDock(rect.value, minimised.value)
  }

  /** Seek the dock. Opens it first if it is closed and we know which video. */
  function seek(seconds: number): void {
    pendingSeek.value = Math.max(0, Math.round(seconds))
    if (videoId.value) {
      visible.value = true
      minimised.value = false
    }
  }

  /**
   * Read and clear the pending seek atomically. This is the intended way for
   * the player to consume it: returning-then-nulling in one step means a
   * re-firing watcher can't re-apply a stale seek, and a value that's already
   * been taken is never silently lost or reapplied.
   */
  function takePendingSeek(): number | null {
    const value = pendingSeek.value
    pendingSeek.value = null
    return value
  }

  return {
    videoId, title, visible, minimised, rect, pendingSeek, currentTime, playing,
    hydrate, open, close, toggleMinimise, seek, takePendingSeek,
  }
}

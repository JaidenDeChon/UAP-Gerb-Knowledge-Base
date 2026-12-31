<script setup lang="ts">
import { Minus, Move, Square, X } from '@lucide/vue'
import { useDraggable } from '@vueuse/core'
import { clampRect, persistDock } from '@/composables/useVideoDock'

/**
 * App-global video dock: a draggable, resizable YouTube player mounted once
 * in the default layout (outside <main>) so playback survives navigation
 * between wiki notes. See useVideoDock for the shared state it reacts to.
 */

const dock = useVideoDock()

const handle = ref<HTMLElement | null>(null)
// The scoped wrapper that owns the 16:9 box. `new YT.Player(el, ...)` REPLACES
// `el` with YouTube's own <iframe> — the iframe inherits el's class but NOT
// Vue's scoped data-v- attribute, so scoped CSS (including `:deep()`) can only
// ever target it through an ancestor that survives the replacement. `stage`
// is that surviving ancestor; the actual mount node passed to YT.Player is
// created fresh imperatively on every call (see mountPlayer), never reused
// via a template ref, since the previous one may already be gone.
const stage = ref<HTMLElement | null>(null)
/** The dock's root box, measured to keep focused content clear of it. */
const dockEl = ref<HTMLElement | null>(null)
/** Links the minimise button to the body it shows and hides. */
const bodyId = useId()

/** Everything the dock stacks around the video: title bar and borders. */
function chromeHeight(): number {
  const dockEl = handle.value?.parentElement
  if (!dockEl) return 0
  return Math.max(0, dockEl.offsetHeight - (stage.value?.offsetHeight ?? 0))
}

/** `clampRect` against the live viewport, leaving room for the chrome. */
function fit(rect: typeof dock.rect.value): typeof dock.rect.value {
  return clampRect(rect, window.innerWidth, window.innerHeight, chromeHeight())
}

/**
 * True while the dock is being dragged or resized. The YouTube iframe is a
 * separate document, so a fast pointer that lands on it stops reporting
 * moves to this page and the dock drops out from under the cursor; the
 * iframe ignores the pointer while this is set.
 */
const interacting = ref(false)

const isMobile = ref(false)
function syncViewport(): void {
  isMobile.value = window.matchMedia(BELOW_SHELL_QUERY).matches
  // A rect saved on a large display must not reopen offscreen on a smaller
  // one, so re-clamp against the live viewport on every resize too.
  dock.rect.value = fit(dock.rect.value)
}

/* ---------------------------------------------------------------- drag -- */

const { x, y } = useDraggable(handle, {
  initialValue: { x: dock.rect.value.x, y: dock.rect.value.y },
  preventDefault: true,
  disabled: computed(() => isMobile.value),
  onStart(_position, event) {
    interacting.value = true
    // Capture keeps the moves coming from the title bar even when the pointer
    // outruns it, so a quick drag no longer loses its hold on the window.
    try {
      handle.value?.setPointerCapture(event.pointerId)
    }
    catch {
      // Capture is a robustness measure, not a hard requirement.
    }
  },
  onEnd(_position, event) {
    interacting.value = false
    try {
      handle.value?.releasePointerCapture(event.pointerId)
    }
    catch {
      // Already released — fine.
    }
    dock.rect.value = fit({ ...dock.rect.value, x: x.value, y: y.value })
    x.value = dock.rect.value.x
    y.value = dock.rect.value.y
    persistDock(dock.rect.value, dock.minimised.value)
  },
})

/* -------------------------------------------------------------- resize -- */

let resizing = false
function startResize(event: PointerEvent): void {
  if (isMobile.value) return
  // Consume the press: its default action starts a text selection, which then
  // follows the cursor across the page for the whole resize. The class also
  // suppresses selection page-wide while the drag lasts, and keeps the resize
  // cursor even when the pointer strays off the grip.
  event.preventDefault()
  document.documentElement.classList.add('ufo-dock-resizing')
  interacting.value = true
  resizing = true
  const startX = event.clientX
  const startW = dock.rect.value.w

  // Without pointer capture, releasing outside the viewport never delivers a
  // `pointerup` to window, so `up()` never runs: `resizing` gets stuck true
  // and this listener pair leaks (stacking another pair on the next resize).
  // Capturing on the grip re-targets pointer events to it regardless of
  // where the cursor ends up, guaranteeing pointerup still bubbles to window.
  const grip = event.currentTarget as Element
  try {
    grip.setPointerCapture(event.pointerId)
  }
  catch {
    // Capture is a robustness measure, not a hard requirement — proceed uncaptured.
  }

  function move(e: PointerEvent): void {
    if (!resizing) return
    dock.rect.value = fit({ ...dock.rect.value, x: x.value, y: y.value, w: startW + (e.clientX - startX) })
  }
  function up(): void {
    resizing = false
    interacting.value = false
    document.documentElement.classList.remove('ufo-dock-resizing')
    try {
      grip.releasePointerCapture(event.pointerId)
    }
    catch {
      // Already released (e.g. the grip left the DOM mid-resize) — fine.
    }
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    persistDock(dock.rect.value, dock.minimised.value)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
}

/* ------------------------------------------------- YouTube IFrame API -- */

interface Player {
  seekTo: (seconds: number, allowSeekAhead: boolean) => void
  getIframe: () => HTMLIFrameElement
  getCurrentTime: () => number
  getPlayerState: () => number
  destroy: () => void
}
/** `YT.PlayerState.PLAYING` — the only state the poll below runs in. */
const PLAYING = 1

let player: Player | null = null
/**
 * True once the current player's `onReady` has fired. Between `new YT.Player`
 * and that event the object exists but `seekTo` is not yet wired up, so a
 * seek arriving in that window must stay pending for `onReady` to consume.
 */
let ready = false
let apiReady: Promise<void> | null = null

/* ------------------------------------------------- playback position -- */

// The IFrame API has no "timeupdate" event, so while the video plays a 1s
// poll copies `getCurrentTime()` into the shared dock state (useVideoDock's
// `currentTime`) for anything that follows the video — the timeline's "now
// discussing" marker, for one. The poll only runs while PLAYING; every
// state change (pause, seek, buffer, end) takes one immediate sample so a
// paused-and-scrubbed player still reports where it is.
let poll: ReturnType<typeof setInterval> | null = null

function sampleTime(): void {
  if (!player) return
  try {
    const t = player.getCurrentTime()
    if (Number.isFinite(t)) dock.currentTime.value = Math.floor(t)
  }
  catch {
    // The player can be mid-teardown when a late tick fires; skip the sample.
  }
}

function setPolling(on: boolean): void {
  if (on && !poll) poll = setInterval(sampleTime, 1000)
  if (!on && poll) {
    clearInterval(poll)
    poll = null
  }
}

/** YouTube leaves its iframe untitled; screen readers then announce a bare "frame". */
function labelIframe(): void {
  if (!player || !ready) return
  try {
    player.getIframe().title = `YouTube video: ${dock.title.value || 'Now playing'}`
  }
  catch {
    // Mid-teardown — the next player labels itself in its own onReady.
  }
}

function seekPlayer(seconds: number): void {
  player?.seekTo(seconds, true)
  // Report the new position at once rather than waiting for the next tick,
  // so a cue click moves the timeline's marker in the same frame.
  dock.currentTime.value = seconds
}

/** Load the IFrame API once, lazily — never on a cold page load. */
function loadApi(): Promise<void> {
  if (apiReady) return apiReady
  apiReady = new Promise<void>((resolve) => {
    const w = window as unknown as Record<string, unknown>
    if (w.YT && (w.YT as { Player?: unknown }).Player) { resolve(); return }
    const prev = w.onYouTubeIframeAPIReady as (() => void) | undefined
    w.onYouTubeIframeAPIReady = () => { prev?.(); resolve() }
    const script = document.createElement('script')
    script.src = 'https://www.youtube.com/iframe_api'
    document.head.appendChild(script)
  })
  return apiReady
}

function destroyPlayer(): void {
  setPolling(false)
  dock.playing.value = false
  ready = false
  player?.destroy()
  player = null
}

async function mountPlayer(id: string): Promise<void> {
  await loadApi()
  await nextTick()
  if (!stage.value) return
  destroyPlayer()
  // Fresh mount node every time: `stage` is the scoped wrapper Vue owns and
  // re-renders safely, but YT.Player replaces whatever element it's given
  // with its own <iframe> — reusing a template ref to that element would
  // hand YT.Player an already-detached node on a second open.
  stage.value.replaceChildren()
  const mountEl = document.createElement('div')
  stage.value.appendChild(mountEl)
  const YT = (window as unknown as { YT: any }).YT
  ready = false
  player = new YT.Player(mountEl, {
    videoId: id,
    playerVars: { rel: 0, modestbranding: 1, playsinline: 1 },
    events: {
      onReady() {
        ready = true
        labelIframe()
        // Atomic consume: a seek queued before the player was ready is picked
        // up exactly once here, never re-applied by the watcher below.
        const seconds = dock.takePendingSeek()
        if (seconds !== null) seekPlayer(seconds)
        else sampleTime()
      },
      onStateChange(event: { data: number }) {
        const isPlaying = event.data === PLAYING
        dock.playing.value = isPlaying
        setPolling(isPlaying)
        sampleTime()
      },
    },
  })
}

// A new id mounts a player; `dock.close()` clearing it tears the player down
// with it, so a stale iframe doesn't keep playing (and polling) behind a
// hidden dock. The old player is destroyed synchronously here, before the
// async mount: `open({ videoId, at })` sets `videoId` and `pendingSeek` in
// one go, and both watchers run in the same flush — with the previous
// player still alive, the seek watcher below would apply the new video's
// cue to the OLD player and the new one would come up at 0:00.
watch(() => dock.videoId.value, (id) => {
  destroyPlayer()
  if (id) mountPlayer(id)
})

// A seek arriving after the player already exists applies here; one arriving
// before it is ready is picked up by onReady above. takePendingSeek() clears
// the value in the same step it's read, so this can't re-fire on its own
// write and re-apply a stale seek, and onReady can't also consume it.
watch(() => dock.pendingSeek.value, (seconds) => {
  if (seconds === null || !player || !ready) return
  const taken = dock.takePendingSeek()
  if (taken !== null) seekPlayer(taken)
})

watch(() => dock.title.value, labelIframe)

// The title bar only exists once the dock opens (it sits behind a v-if), so
// re-fit then too, now that its height can be measured.
watch(handle, (el) => {
  if (!el) return
  dock.rect.value = fit(dock.rect.value)
  x.value = dock.rect.value.x
  y.value = dock.rect.value.y
})

onMounted(() => {
  dock.hydrate()
  syncViewport()
  x.value = dock.rect.value.x
  y.value = dock.rect.value.y
  window.addEventListener('resize', syncViewport)
  if (dock.videoId.value) mountPlayer(dock.videoId.value)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', syncViewport)
  destroyPlayer()
  observer?.disconnect()
  clearScrollPadding()
})

/* ------------------------------------------- keep focus clear of it -- */

// The dock floats over the page, so a control scrolled into view by Tab could
// land underneath it (WCAG 2.4.11). While it is open, scroll padding keeps a
// dock's height (plus a gap) clear at the bottom of the viewport; on a phone,
// where it is pinned across the bottom, <main> also gets the same padding so
// the last of the content can scroll out from under it.
let observer: ResizeObserver | null = null

function clearScrollPadding(): void {
  document.documentElement.style.scrollPaddingBottom = ''
  const main = document.querySelector('main')
  if (main) main.style.paddingBottom = ''
}

function syncScrollPadding(): void {
  const el = dockEl.value
  if (!el || !dock.visible.value) {
    clearScrollPadding()
    return
  }
  const clear = `${el.offsetHeight + 16}px`
  document.documentElement.style.scrollPaddingBottom = clear
  const main = document.querySelector('main')
  if (main) main.style.paddingBottom = isMobile.value ? clear : ''
}

watch(dockEl, (el) => {
  observer?.disconnect()
  observer = null
  if (el && typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(syncScrollPadding)
    observer.observe(el)
  }
  syncScrollPadding()
})
watch([() => dock.visible.value, isMobile], syncScrollPadding, { flush: 'post' })

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') dock.close()
}

/** Arrow keys nudge the dock when the drag handle has focus. */
function nudge(dx: number, dy: number): void {
  if (isMobile.value) return
  dock.rect.value = fit({ ...dock.rect.value, x: x.value + dx, y: y.value + dy })
  x.value = dock.rect.value.x
  y.value = dock.rect.value.y
  persistDock(dock.rect.value, dock.minimised.value)
}

/** Plus/equals and minus resize the dock from the keyboard, like the grip. */
function onBarKeydown(event: KeyboardEvent): void {
  if (isMobile.value) return
  const step = event.key === '+' || event.key === '=' ? 32 : event.key === '-' ? -32 : 0
  if (!step) return
  event.preventDefault()
  dock.rect.value = fit({ ...dock.rect.value, x: x.value, y: y.value, w: dock.rect.value.w + step })
  x.value = dock.rect.value.x
  y.value = dock.rect.value.y
  persistDock(dock.rect.value, dock.minimised.value)
}

/**
 * Moves the dock to the next corner, clockwise: a single-click alternative to
 * dragging it (WCAG 2.5.7) that works with any pointer.
 */
function moveToNextCorner(): void {
  if (isMobile.value) return
  const margin = 24
  const { w } = dock.rect.value
  const h = dockEl.value?.offsetHeight ?? dock.rect.value.h
  const vw = window.innerWidth
  const vh = window.innerHeight
  const right = x.value + w / 2 > vw / 2
  const bottom = y.value + h / 2 > vh / 2
  // top-left → top-right → bottom-right → bottom-left → top-left
  const next = !right && !bottom
    ? { x: vw - w - margin, y: margin }
    : right && !bottom
      ? { x: vw - w - margin, y: vh - h - margin }
      : right && bottom
        ? { x: margin, y: vh - h - margin }
        : { x: margin, y: margin }
  dock.rect.value = fit({ ...dock.rect.value, ...next })
  x.value = dock.rect.value.x
  y.value = dock.rect.value.y
  persistDock(dock.rect.value, dock.minimised.value)
}

/** Text for the always-mounted status region, so opening the dock is announced. */
const statusText = computed(() => dock.visible.value && dock.videoId.value
  ? `Playing ${dock.title.value || 'a video'} in the mini-player`
  : '')

const style = computed(() => isMobile.value
  ? {}
  : { left: `${x.value}px`, top: `${y.value}px`, width: `${dock.rect.value.w}px` })
</script>

<template>
  <!-- Mounted for the component's whole life (outside the v-if) so a change
       of its text is announced; a region mounted with its text is not. -->
  <p class="sr-only" role="status">{{ statusText }}</p>
  <Transition name="ufo-dock">
    <div
      v-if="dock.visible.value && dock.videoId.value"
      ref="dockEl"
      class="ufo-dock"
      :class="{ 'is-mobile': isMobile, 'is-min': dock.minimised.value, 'is-interacting': interacting }"
      :style="style"
      role="complementary"
      aria-label="Video mini-player"
      @keydown="onKeydown"
    >
      <header
        ref="handle"
        class="ufo-dock-bar"
        :tabindex="isMobile ? -1 : 0"
        :role="isMobile ? undefined : 'group'"
        :aria-label="isMobile ? undefined : 'Mini-player title bar. Arrow keys move it, plus and minus resize it'"
        @keydown="onBarKeydown"
        @keydown.up.prevent="nudge(0, -16)"
        @keydown.down.prevent="nudge(0, 16)"
        @keydown.left.prevent="nudge(-16, 0)"
        @keydown.right.prevent="nudge(16, 0)"
      >
        <span class="ufo-dock-title">{{ dock.title.value || 'Now playing' }}</span>
        <button
          v-if="!isMobile"
          type="button"
          class="ufo-dock-btn"
          aria-label="Move the mini-player to the next corner"
          title="Move to the next corner"
          @click="moveToNextCorner"
        >
          <Move class="size-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="ufo-dock-btn"
          :aria-label="dock.minimised.value ? 'Restore the mini-player' : 'Minimise the mini-player'"
          :aria-expanded="!dock.minimised.value"
          :aria-controls="bodyId"
          @click="dock.toggleMinimise()"
        >
          <component :is="dock.minimised.value ? Square : Minus" class="size-3.5" aria-hidden="true" />
        </button>
        <button type="button" class="ufo-dock-btn" aria-label="Close the mini-player" @click="dock.close()">
          <X class="size-3.5" aria-hidden="true" />
        </button>
      </header>

      <div v-show="!dock.minimised.value" :id="bodyId" class="ufo-dock-body">
        <div ref="stage" class="ufo-dock-stage" />
        <span
          v-if="!isMobile"
          class="ufo-dock-grip"
          aria-hidden="true"
          @pointerdown="startResize"
        />
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.ufo-dock {
  position: fixed;
  /* Below the command palette's overlay/content (--z-overlay, app/components/ui/dialog/*)
     and the mobile sidebar drawer + scrim (--z-drawer/--z-scrim, app/layouts/default.vue)
     so neither surface gets covered by (or stays clickable through) a docked player. */
  z-index: var(--z-dock);
  overflow: hidden;
  border: 1px solid hsl(var(--border));
  border-radius: var(--radius-lg);
  background: hsl(var(--popover));
  box-shadow: var(--shadow-lg);
}
.ufo-dock-bar {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 4px 4px 10px;
  border-bottom: 1px solid hsl(var(--border));
  background: hsl(var(--card));
  cursor: grab;
  user-select: none;
}
.ufo-dock-bar:active { cursor: grabbing; }
/* Inset: .ufo-dock's overflow:hidden clips the global outer focus ring. */
.ufo-dock-bar:focus-visible { box-shadow: inset 0 0 0 2px hsl(var(--ring)); }
.ufo-dock.is-mobile .ufo-dock-bar { cursor: default; }

.ufo-dock-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: hsl(var(--muted-foreground));
}
.ufo-dock-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border-radius: var(--radius-sm);
  color: hsl(var(--muted-foreground));
  transition: background-color var(--dur-fast) var(--ease-standard),
    color var(--dur-fast) var(--ease-standard),
    transform var(--dur-fast) var(--ease-standard);
}
.ufo-dock-btn:hover {
  background: hsl(var(--accent));
  color: hsl(var(--foreground));
}
.ufo-dock-btn:active {
  transform: scale(0.92);
}

@media (prefers-reduced-motion: reduce) {
  .ufo-dock-btn {
    transition: none;
  }
  .ufo-dock-btn:active {
    transform: none;
  }
}

.ufo-dock-body { position: relative; }
/* This wrapper — not its child — is what YouTube's iframe never replaces, so
   it's the only element that can reliably size it. See the `stage` ref
   comment in <script>. */
.ufo-dock-stage { position: relative; aspect-ratio: 16 / 9; width: 100%; }
.ufo-dock-stage :deep(iframe) {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
}

.ufo-dock.is-interacting .ufo-dock-stage {
  pointer-events: none;
}

.ufo-dock-grip {
  touch-action: none;
  position: absolute;
  right: 0;
  bottom: 0;
  width: 16px;
  height: 16px;
  cursor: nwse-resize;
  background: linear-gradient(
    135deg, transparent 50%, hsl(var(--border)) 50%, hsl(var(--border)) 100%
  );
}

/* Below the shell breakpoint the dock is bottom-docked and fixed.
   A draggable window on a phone fights the sidebar overlay at the same width. */
.ufo-dock.is-mobile {
  inset: auto 0 0 0;
  width: 100%;
  border-radius: 0;
  border-inline: 0;
  border-bottom: 0;
}

.ufo-dock-enter-active,
.ufo-dock-leave-active {
  transition: opacity var(--dur-base) var(--ease-out), transform var(--dur-base) var(--ease-out);
}
.ufo-dock-enter-from,
.ufo-dock-leave-to {
  opacity: 0;
  transform: translateY(8px) scale(0.98);
}

@media (prefers-reduced-motion: reduce) {
  .ufo-dock-enter-active,
  .ufo-dock-leave-active {
    transition: none;
  }
}
</style>

<style>
/* Page-wide while the dock is being resized (set in startResize). */
.ufo-dock-resizing,
.ufo-dock-resizing * {
  user-select: none !important;
  cursor: nwse-resize !important;
}
</style>

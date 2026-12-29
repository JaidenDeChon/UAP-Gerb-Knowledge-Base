<script setup lang="ts">
import { LocateFixed } from '@lucide/vue'
import type { GraphEdge, GraphNode } from '#shared/types/wiki'
import type { Bounds } from '~/utils/graph'
import { buildAdjacency, clamp, fanLayout, fitView, LOCAL_MAX_NODES, localSubgraph } from '~/utils/graph'

const props = withDefaults(defineProps<{
  activePath?: string | null
  minimized?: boolean
  /**
   * Draw the note's WHOLE 1-hop ring instead of the docked map's 18-node budget.
   * For the expanded dialog, which has the room the inline widget doesn't.
   */
  full?: boolean
  height?: number | string
}>(), {
  activePath: null,
  minimized: false,
  full: false,
})

const emit = defineEmits<{ select: [node: GraphNode] }>()

const { data: payload } = useGraph()

/* ------------------------------------------------------------------ scene -- */

interface Scene {
  nodes: GraphNode[]
  edges: GraphEdge[]
  bounds: Bounds
  local: boolean
  /** Plate bearing per node index — the fan's, so plates anchor radially out. */
  ang: Float64Array
}

const EMPTY_BOUNDS: Bounds = { minX: 0, minY: 0, maxX: 0, maxY: 0 }
const NO_ANG = new Float64Array(0)

// Tighter than the site map's MIN_ZOOM: a fan authored at 1:1 in a 3:2 widget
// has nothing left to read below this. Shared by wheel and pinch.
const ZOOM_MIN = 0.15
const ZOOM_MAX = 4

// Docked + an active note → the note's neighbourhood, fanned. Otherwise the whole
// precomputed graph. Recomputes only on payload / activePath / minimized changes
// (never on hover, pan or zoom), so the fan solves at most once per nav.
//
// The local map IS the site map's selected state: its note is permanently the
// pinned node, so it uses the same `fanLayout` and the same name plates. The one
// difference is scale. The site map solves the fan at the live camera scale and
// keeps its plates at a fixed screen size; here the whole arrangement — plates
// included — is scaled to fit the frame, so a 246-link fan (~1800px across, far
// wider than any dialog) is never cropped and its plates can never collide.
const scene = computed<Scene>(() => {
  const p = payload.value
  if (!p) return { nodes: [], edges: [], bounds: EMPTY_BOUNDS, local: false, ang: NO_ANG }

  if (props.minimized && props.activePath) {
    const idx = p.nodes.findIndex(n => n.p === props.activePath)
    if (idx >= 0) {
      // `full` budgets the note plus its entire ring — exactly, on purpose. An
      // unbounded budget would leave headroom after the ring and let the 2-hop
      // pass keep expanding, pulling in most of the graph; spending it to the
      // last slot skips that pass and leaves the ring, whole.
      //
      // Never below the docked budget, though: a note with 7 links would then
      // draw 7 neighbours where the inline map draws 18 (it has slack left for
      // the 2-hop ring), and expanding a map is a strange way to see less.
      const maxNodes = props.full
        ? Math.max(LOCAL_MAX_NODES, 1 + (p.nodes[idx]!.d ?? 0))
        : LOCAL_MAX_NODES
      const sub = localSubgraph(p, idx, { maxNodes })
      // localSubgraph puts the active note at index 0 and hands back copies, so
      // rewriting positions here can't disturb the shared payload.
      const f = sub.nodes[0]!
      const members = sub.nodes.slice(1)
      // Members keep their TRUE relative positions going in — that's what the fan
      // reads bearings from, so it opens where the neighbours already sit.
      const fan = fanLayout(
        { x: 0, y: 0, r: radiusOf(f.d, false), label: f.l },
        members.map(m => ({ x: m.x - f.x, y: m.y - f.y, r: radiusOf(m.d, false), label: m.l })),
      )
      const ang = new Float64Array(sub.nodes.length)
      f.x = 0
      f.y = 0
      members.forEach((m, j) => {
        const pl = fan.members[j]!
        m.x = pl.x
        m.y = pl.y
        ang[j + 1] = pl.ang
      })
      // fanLayout's bounds already box every plate, so the fit leaves room for
      // the labels rather than clipping them at the frame edge.
      return { nodes: sub.nodes, edges: sub.edges, bounds: fan.bounds, local: true, ang }
    }
  }

  return { nodes: p.nodes, edges: p.edges, bounds: p.bounds, local: false, ang: NO_ANG }
})

// path → canonical payload node, so `select` always emits a real GraphNode
// (with its global index) even when a docked subgraph node was clicked.
const pathToNode = computed(() => {
  const m = new Map<string, GraphNode>()
  const p = payload.value
  if (p) for (const n of p.nodes) m.set(n.p, n)
  return m
})

const adjacency = computed(() => buildAdjacency(scene.value.edges, scene.value.nodes.length))

/* ------------------------------------------------------------- view state -- */

// Split so panning (`pan`) never invalidates the k-dependent screen coordinates.
const pan = shallowRef({ x: 0, y: 0 })
const k = shallowRef(1)
const hoverIndex = shallowRef<number | null>(null)
const size = shallowRef({ w: 0, h: 0 })
const grabbing = shallowRef(false)

let hasUserAdjusted = false

const activeSceneIndex = computed<number | null>(() => {
  if (!props.activePath) return null
  const s = scene.value
  if (s.local) return 0
  const i = s.nodes.findIndex(n => n.p === props.activePath)
  return i >= 0 ? i : null
})

const focusIndex = computed<number | null>(() => hoverIndex.value ?? activeSceneIndex.value)

const neighbourSet = computed<Set<number>>(() => {
  const f = focusIndex.value
  if (f == null) return new Set()
  return new Set(adjacency.value[f] ?? [])
})

// Node positions pre-multiplied by k; the group is then only translated by pan,
// so a pan is a single transform write and node/edge geometry never recomputes.
const pts = computed(() => {
  const z = k.value
  const ns = scene.value.nodes
  const out = new Array<{ x: number, y: number }>(ns.length)
  for (let i = 0; i < ns.length; i++) out[i] = { x: ns[i]!.x * z, y: ns[i]!.y * z }
  return out
})

const groupTransform = computed(() => `translate(${pan.value.x} ${pan.value.y})`)

const gridStyle = computed(() => ({
  backgroundColor: 'hsl(var(--background))',
}))

function radiusOf(degree: number, emphasized: boolean): number {
  return clamp(3 + Math.sqrt(degree) * 1.15, 3, 14) + (emphasized ? 3 : 0)
}

// Focus-independent node geometry. Only recomputes on zoom / scene change, so a
// hover never rebuilds this ~1.1k-element list. Emphasis (fill + radius bump) and
// dimming are applied per-node in the template so a hover touches only the DOM of
// the few nodes whose class actually flips — the rest dim via the CSS cascade.
const nodesGeom = computed(() => {
  const ns = scene.value.nodes
  const p = pts.value
  const out = new Array<{ i: number, cx: number, cy: number, r: number }>(ns.length)
  for (let i = 0; i < ns.length; i++) {
    out[i] = { i, cx: p[i]!.x, cy: p[i]!.y, r: radiusOf(ns[i]!.d, false) }
  }
  return out
})

const focused = computed(() => focusIndex.value != null)

// The full map draws all ~6.3k edges at once; across a spread-out field they
// stack into a solid wash at the design's 0.4, so fade them to a faint substrate
// and let the green focus edges carry connectivity on hover. The docked mini-map
// shows only a handful of edges, so it keeps them legible.
const baseEdgeOpacity = computed(() => {
  const base = scene.value.nodes.length > 120 ? 0.16 : 0.4
  return focused.value ? base * 0.45 : base
})

// The full edge set, drawn once and kept mounted. Its `d` is independent of the
// focus, so hovering never re-serialises the ~6.3k-segment path — only its
// stroke-opacity toggles (0.4 → 0.15) to dim the non-incident edges.
const baseEdgePath = computed(() => {
  const p = pts.value
  const segs: string[] = []
  for (const [a, b] of scene.value.edges) {
    const pa = p[a]
    const pb = p[b]
    if (!pa || !pb) continue
    segs.push(`M${Math.round(pa.x)} ${Math.round(pa.y)}L${Math.round(pb.x)} ${Math.round(pb.y)}`)
  }
  return segs.join('')
})

// Only the focus node's incident edges (a handful), overdrawn in the primary
// colour on top of the dimmed base. Cheap to rebuild per focus change.
const activeEdgePath = computed(() => {
  const f = focusIndex.value
  if (f == null) return ''
  const p = pts.value
  const pf = p[f]
  if (!pf) return ''
  const fx = Math.round(pf.x)
  const fy = Math.round(pf.y)
  const segs: string[] = []
  for (const j of adjacency.value[f] ?? []) {
    const pj = p[j]
    if (!pj) continue
    segs.push(`M${fx} ${fy}L${Math.round(pj.x)} ${Math.round(pj.y)}`)
  }
  return segs.join('')
})

const labelsRender = computed(() => {
  const s = scene.value
  const ns = s.nodes
  const p = pts.value
  const f = focusIndex.value
  const nb = neighbourSet.value
  const act = activeSceneIndex.value
  const hov = hoverIndex.value
  const { x: px, y: py } = pan.value
  const { w, h } = size.value
  const margin = 80

  const out: { i: number, x: number, y: number, text: string, focused: boolean }[] = []
  const added = new Set<number>()
  const add = (i: number): void => {
    if (added.has(i)) return
    added.add(i)
    const emphasized = i === act || i === hov
    const r = radiusOf(ns[i]!.d, emphasized)
    out.push({ i, x: p[i]!.x, y: p[i]!.y + r + 13, text: ns[i]!.l, focused: i === f })
  }

  // The local map names every node, on the fan's HTML plates (see `plates`) —
  // the same treatment the site map's pinned state uses. No SVG text there.
  if (s.local) return out

  if (f != null) {
    add(f)
    nb.forEach(add)
  }
  if (k.value >= 0.9) {
    for (let i = 0; i < ns.length; i++) {
      const sx = px + p[i]!.x
      const sy = py + p[i]!.y
      if (sx >= -margin && sx <= w + margin && sy >= -margin && sy <= h + margin) add(i)
    }
  }
  return out
})

/* ----------------------------------------------------------------- plates -- */

/**
 * The fan's name plates — the same UI as the site map's pinned state: the focus
 * gets a title panel centred under its disc, every neighbour a plate anchored
 * radially outward along its fan bearing.
 *
 * `scale(k)` is what lets the fan fit. `fanLayout` separates footprints in plate
 * space, so scaling the plate by exactly the same k as its position keeps the
 * whole arrangement proportional — plates that don't overlap at scale 1 cannot
 * overlap at any other scale. (The site map instead pins plates to a fixed
 * screen size and re-solves the fan whenever the zoom moves.)
 *
 * transform-origin is 0 0, so the transforms compose predictably: the trailing
 * %-translate is the anchor (a plate pointing left has its right edge on the
 * node), and it scales with everything else.
 */
const plates = computed(() => {
  const s = scene.value
  if (!s.local) return []
  const { x: px, y: py } = pan.value
  const z = k.value
  const out: { i: number, l: string, style: string }[] = []
  for (let i = 1; i < s.nodes.length; i++) {
    const n = s.nodes[i]!
    const a = s.ang[i]!
    const ca = Math.cos(a)
    const sa = Math.sin(a)
    const r = radiusOf(n.d, false)
    const sx = px + (n.x + ca * (r + 5)) * z
    const sy = py + (n.y + sa * (r + 5)) * z
    out.push({
      i,
      l: n.l,
      style: `transform: translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) scale(${z.toFixed(3)}) translate(${(ca * 50 - 50).toFixed(1)}%, ${(sa * 50 - 50).toFixed(1)}%)`,
    })
  }
  return out
})

/** The focused note's title panel, centred below its disc (fanLayout boxes it there). */
const titlePanel = computed<{ l: string, style: string } | null>(() => {
  const s = scene.value
  const f = s.nodes[0]
  if (!s.local || !f) return null
  const z = k.value
  const sx = pan.value.x + f.x * z
  const sy = pan.value.y + (f.y + radiusOf(f.d, false) + 3 + 7) * z
  return {
    l: f.l,
    style: `transform: translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) scale(${z.toFixed(3)}) translate(-50%, 0)`,
  }
})

const showGraph = computed(() => !!payload.value && size.value.w > 0 && scene.value.nodes.length > 0)

/* -------------------------------------------------------------------- fit -- */

function fitToScene(): void {
  const s = scene.value
  const { w, h } = size.value
  if (w <= 0 || h <= 0 || s.nodes.length === 0) return
  const v = fitView(s.bounds, w, h, props.minimized ? 24 : 40)
  let { x, y, k: z } = v
  // The fan is authored at 1:1 — its ring gaps and plate sizes ARE the intended
  // px. Fitting is only ever allowed to shrink it: a small neighbourhood would
  // otherwise be magnified to fill the frame, which just blows the plates up.
  // Big fans still scale down to fit (that's the whole point).
  if (s.local && z > 1) {
    z = 1
    x = w / 2 - ((s.bounds.minX + s.bounds.maxX) / 2) * z
    y = h / 2 - ((s.bounds.minY + s.bounds.maxY) / 2) * z
  }
  pan.value = { x, y }
  k.value = z
  hasUserAdjusted = false
}

watch(() => scene.value, () => {
  if (hoverRaf) {
    cancelAnimationFrame(hoverRaf)
    hoverRaf = 0
  }
  hoverQueued = false
  pendingHover = null
  hoverIndex.value = null
  fitToScene()
})

watch(() => size.value, () => {
  if (!hasUserAdjusted) fitToScene()
})

/* ------------------------------------------------------------ interaction -- */

const containerRef = ref<HTMLElement | null>(null)

function nodeIndexFromEvent(e: Event): number | null {
  const t = e.target
  if (t instanceof SVGCircleElement) {
    const d = t.getAttribute('data-i')
    if (d != null) return Number(d)
  }
  return null
}

// Every pointer currently down, keyed by id — one pans, two pinch. A scalar
// `pointerId` was enough while only panning existed, but the second finger of a
// pinch overwrote it, so a spread dragged the map sideways and never zoomed.
const pointers = new Map<number, { x: number, y: number }>()
let lastX = 0
let lastY = 0
let travel = 0
let downNode: number | null = null
let pendingDx = 0
let pendingDy = 0
let panRaf = 0

// Pinch state, captured at the moment the second finger lands: the graph point
// under the midpoint is held still while `k` follows the spread ratio.
let pinching = false
let pinchRaf = 0
let pinchDist0 = 0
let pinchK0 = 1
let pinchGX = 0
let pinchGY = 0

/** The two oldest live pointers — Map preserves insertion order. */
function twoPointers(): [{ x: number, y: number }, { x: number, y: number }] | null {
  if (pointers.size < 2) return null
  const it = pointers.values()
  return [it.next().value!, it.next().value!]
}

/** Pinch midpoint in container-local px, or null if it can't be measured. */
function pinchMidpoint(): { x: number, y: number, dist: number } | null {
  const pts = twoPointers()
  const rect = containerRef.value?.getBoundingClientRect()
  if (!pts || !rect) return null
  return {
    x: (pts[0].x + pts[1].x) / 2 - rect.left,
    y: (pts[0].y + pts[1].y) / 2 - rect.top,
    dist: Math.max(1, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)),
  }
}

function beginPinch(): void {
  const m = pinchMidpoint()
  if (!m) return
  // Drop any pan the first finger left queued, or its rAF would slide the map
  // out from under the pinch on the next frame.
  if (panRaf) cancelAnimationFrame(panRaf)
  panRaf = 0
  pendingDx = 0
  pendingDy = 0
  pinchDist0 = m.dist
  pinchK0 = k.value
  pinchGX = (m.x - pan.value.x) / k.value
  pinchGY = (m.y - pan.value.y) / k.value
  pinching = true
}

// Recomputed from the live finger positions rather than accumulated deltas, so
// coalescing to one commit per frame can't drift.
function queuePinch(): void {
  if (pinchRaf) return
  pinchRaf = requestAnimationFrame(() => {
    pinchRaf = 0
    const m = pinchMidpoint()
    if (!pinching || !m) return
    const next = clamp(pinchK0 * (m.dist / pinchDist0), ZOOM_MIN, ZOOM_MAX)
    pan.value = { x: m.x - pinchGX * next, y: m.y - pinchGY * next }
    k.value = next
    hasUserAdjusted = true
  })
}

function onPointerDown(e: PointerEvent): void {
  if (e.pointerType === 'mouse' && e.button !== 0) return
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  ;(e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId)
  if (pointers.size === 2) {
    beginPinch()
    travel = Infinity // a pinch is never a tap
    downNode = null
  }
  else if (pointers.size === 1) {
    lastX = e.clientX
    lastY = e.clientY
    travel = 0
    downNode = nodeIndexFromEvent(e)
    grabbing.value = true
  }
}

function onPointerMove(e: PointerEvent): void {
  const entry = pointers.get(e.pointerId)
  if (!entry) return
  entry.x = e.clientX
  entry.y = e.clientY

  if (pinching) {
    queuePinch()
    return
  }

  // Only the first finger down pans; a third one during a pinch is ignored.
  if (e.pointerId !== pointers.keys().next().value) return
  const dx = e.clientX - lastX
  const dy = e.clientY - lastY
  lastX = e.clientX
  lastY = e.clientY
  travel += Math.abs(dx) + Math.abs(dy)
  pendingDx += dx
  pendingDy += dy
  if (panRaf) return
  panRaf = requestAnimationFrame(() => {
    panRaf = 0
    pan.value = { x: pan.value.x + pendingDx, y: pan.value.y + pendingDy }
    pendingDx = 0
    pendingDy = 0
    hasUserAdjusted = true
  })
}

function onPointerUp(e: PointerEvent): void {
  if (!pointers.delete(e.pointerId)) return
  const el = e.currentTarget as SVGSVGElement
  if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
  if (pointers.size < 2) pinching = false
  if (pointers.size === 1) {
    // Hand the pan back to the finger still down, without a jump.
    const rest = pointers.values().next().value!
    lastX = rest.x
    lastY = rest.y
  }
  if (pointers.size === 0) {
    grabbing.value = false
    if (travel < 5 && downNode != null) {
      const node = scene.value.nodes[downNode]
      if (node) emit('select', pathToNode.value.get(node.p) ?? node)
    }
    downNode = null
  }
}

let wheelRaf = 0
let pendingFactor = 1
let wheelX = 0
let wheelY = 0

function onWheel(e: WheelEvent): void {
  e.preventDefault()
  const rect = containerRef.value?.getBoundingClientRect()
  if (!rect) return
  wheelX = e.clientX - rect.left
  wheelY = e.clientY - rect.top
  // A trackpad pinch reaches the page as ctrl+wheel, one event per few pixels
  // of spread — a flat 10% step each time runs to the clamp in a heartbeat. Its
  // delta is proportional to the gesture, so follow that instead, bounded so a
  // ctrl+wheel notch from a mouse (|deltaY| ~100) stays a single sane step.
  pendingFactor *= e.ctrlKey
    ? clamp(Math.exp(-e.deltaY * 0.01), 0.5, 2)
    : e.deltaY < 0 ? 1.1 : 0.9
  if (wheelRaf) return
  wheelRaf = requestAnimationFrame(() => {
    wheelRaf = 0
    const cur = k.value
    const next = clamp(cur * pendingFactor, ZOOM_MIN, ZOOM_MAX)
    pendingFactor = 1
    if (next === cur) return
    const gx = (wheelX - pan.value.x) / cur
    const gy = (wheelY - pan.value.y) / cur
    pan.value = { x: wheelX - gx * next, y: wheelY - gy * next }
    k.value = next
    hasUserAdjusted = true
  })
}

// Hover flips `focusIndex`, which re-dims ~1.1k nodes and re-derives the incident
// edges. Coalesce it to one commit per frame — the same rAF discipline pan and
// zoom already use — so a fast sweep across the dense cluster can't fire that work
// once per node crossed.
let hoverRaf = 0
let pendingHover: number | null = null
let hoverQueued = false

function currentHover(): number | null {
  return hoverQueued ? pendingHover : hoverIndex.value
}

function queueHover(i: number | null): void {
  pendingHover = i
  hoverQueued = true
  if (hoverRaf) return
  hoverRaf = requestAnimationFrame(() => {
    hoverRaf = 0
    hoverQueued = false
    hoverIndex.value = pendingHover
  })
}

function onNodeOver(e: PointerEvent): void {
  const i = nodeIndexFromEvent(e)
  if (i != null) queueHover(i)
}

function onNodeOut(e: PointerEvent): void {
  const i = nodeIndexFromEvent(e)
  if (i != null && currentHover() === i) queueHover(null)
}

function resetView(): void {
  fitToScene()
}

// The docked mini-map re-fits when its container is resized (so the drag-to-resize
// handle reflows the graph) as long as the user hasn't panned it themselves.
defineExpose({ resetView })

/* ------------------------------------------------------------- lifecycle -- */

let ro: ResizeObserver | null = null

onMounted(() => {
  const el = containerRef.value
  if (!el) return
  const measure = (): void => {
    size.value = { w: el.clientWidth, h: el.clientHeight }
  }
  measure()
  ro = new ResizeObserver(measure)
  ro.observe(el)
})

onBeforeUnmount(() => {
  ro?.disconnect()
  ro = null
  if (panRaf) cancelAnimationFrame(panRaf)
  if (pinchRaf) cancelAnimationFrame(pinchRaf)
  if (wheelRaf) cancelAnimationFrame(wheelRaf)
  if (hoverRaf) cancelAnimationFrame(hoverRaf)
})

const rootStyle = computed(() => ({
  height: props.height == null ? '100%' : typeof props.height === 'number' ? `${props.height}px` : props.height,
  width: '100%',
}))

// Keyed on what's drawn: a minimized map with no matching note still shows the whole graph.
const ariaLabel = computed(() =>
  scene.value.local
    ? 'Map of the entries linked to this one. The same entries are listed in the links at the end of the article.'
    : 'Knowledge graph of every entry',
)
</script>

<template>
  <div
    ref="containerRef"
    class="relative overflow-hidden"
    :style="rootStyle"
  >
    <!-- flat surface; the docked assembly owns the border and rounding -->
    <div class="pointer-events-none absolute inset-0" :style="gridStyle" />

    <svg
      v-if="showGraph"
      class="absolute inset-0 h-full w-full select-none"
      :style="{ cursor: grabbing ? 'grabbing' : 'grab', touchAction: 'none' }"
      role="img"
      :aria-label="ariaLabel"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
      @wheel="onWheel"
    >
      <g :transform="groupTransform" @pointerover="onNodeOver" @pointerout="onNodeOut">
        <path
          class="g-edge pointer-events-none stroke-graph-edge"
          fill="none"
          stroke-width="1"
          :stroke-opacity="baseEdgeOpacity"
          vector-effect="non-scaling-stroke"
          :d="baseEdgePath"
        />
        <path
          class="pointer-events-none stroke-primary"
          fill="none"
          stroke-width="1.6"
          :stroke-opacity="0.9"
          vector-effect="non-scaling-stroke"
          :d="activeEdgePath"
        />

        <g class="g-nodes" :class="{ 'has-focus': focused }">
          <circle
            v-for="n in nodesGeom"
            :key="n.i"
            class="g-node cursor-pointer"
            :class="[
              (n.i === hoverIndex || n.i === activeSceneIndex) ? 'fill-primary' : 'fill-graph-node',
              focusIndex != null && (n.i === focusIndex || neighbourSet.has(n.i)) ? 'is-lit' : '',
            ]"
            :data-i="n.i"
            :cx="n.cx"
            :cy="n.cy"
            :r="(n.i === hoverIndex || n.i === activeSceneIndex) ? n.r + 3 : n.r"
          />
        </g>

        <g class="pointer-events-none">
          <text
            v-for="l in labelsRender"
            :key="l.i"
            class="fill-foreground font-sans"
            text-anchor="middle"
            font-size="11"
            :font-weight="l.focused ? 600 : 400"
            :x="l.x"
            :y="l.y"
          >{{ l.text }}</text>
        </g>
      </g>
    </svg>

    <!-- SSR / pre-hydration skeleton -->
    <div v-else class="absolute inset-0 grid place-items-center">
      <span class="font-mono text-xs tracking-[0.1em] text-muted-foreground">LOADING MAP…</span>
    </div>

    <!-- The fan's name plates — same treatment as the site map's pinned state.
         HTML, not SVG, so they get the bordered/blurred panel; positioned (and
         scaled) from `plates` / `titlePanel`. Must sit AFTER the v-if/v-else pair
         above, or it would capture the skeleton's `v-else`. -->
    <template v-if="showGraph && scene.local">
      <!-- `leading-4` / `leading-[18px]` are load-bearing, not styling: they pin the
           plate's box to the height fanLayout separates against (PLATE_H 22 =
           16 + 4 padding + 2 border; PANEL_H 28 = 18 + 8 + 2). Unlike the site map,
           these plates render inside the article's prose, and were inheriting its
           ~28px line-height — 36px tall against a modelled 22, so the fan packed
           them as if they were two-thirds their real size and they collided. -->
      <div
        v-for="plate in plates"
        :key="plate.i"
        aria-hidden="true"
        class="pointer-events-none absolute left-0 top-0 z-10 origin-top-left select-none whitespace-nowrap rounded-md border border-border/50 bg-background/60 px-2 py-0.5 leading-4 backdrop-blur-xl"
        :style="plate.style"
      >
        <span class="font-sans text-[11px] leading-4 text-foreground">{{ plate.l }}</span>
      </div>

      <div
        v-if="titlePanel"
        aria-hidden="true"
        class="pointer-events-none absolute left-0 top-0 z-10 origin-top-left select-none whitespace-nowrap rounded-lg border border-border/50 bg-background/60 px-2.5 py-1 leading-[18px] backdrop-blur-xl"
        :style="titlePanel.style"
      >
        <span class="font-sans text-xs font-medium leading-[18px] text-foreground">{{ titlePanel.l }}</span>
      </div>
    </template>

    <!-- HUD — the full map only; the docked mini-map's chrome lives in its frame. -->
    <div v-if="showGraph && !minimized" class="pointer-events-none absolute inset-0">
      <span
        class="absolute bottom-4 left-4 font-mono text-xs tracking-[0.06em] text-muted-foreground"
      >{{ payload!.nodes.length }} NODES · {{ payload!.edges.length }} LINKS</span>
      <button
        type="button"
        class="g-btn pointer-events-auto absolute right-4 top-4 inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
        aria-label="Reset the view"
        @click="resetView"
      >
        <LocateFixed :size="16" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.g-node {
  opacity: 1;
  transition: opacity var(--dur-fast) var(--ease-standard);
}
/* Focused: fade every node except the focus and its neighbours. The dim is a
   single cascade flip off the parent, so a hover only writes `is-lit` on the few
   lit nodes rather than restyling all ~1.1k circles. */
.g-nodes.has-focus .g-node {
  opacity: 0.28;
}
.g-nodes.has-focus .g-node.is-lit {
  opacity: 1;
}
.g-edge {
  transition: stroke-opacity var(--dur-fast) var(--ease-standard);
}
.g-btn {
  transition:
    background-color var(--dur-fast) var(--ease-standard),
    color var(--dur-fast) var(--ease-standard);
}
</style>

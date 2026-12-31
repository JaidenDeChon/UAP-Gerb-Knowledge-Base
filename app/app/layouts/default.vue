<script setup lang="ts">
import { computed, nextTick, onMounted, watch } from 'vue'
import { onKeyStroke, useMediaQuery } from '@vueuse/core'

const route = useRoute()
const sidebarOpen = useSidebarOpen()
const { collapsed } = useSidebarCollapsed()

// The sidebar's width lives in one CSS variable (main.css, --ufo-sidebar-w),
// switched by this attribute so the sidebar and everything positioned beside
// it (the loader, the reveal veil) agree. On <html> and server-rendered, so
// the first paint already has the right width.
useHead({
  htmlAttrs: {
    'data-sidebar': computed(() => (collapsed.value ? 'rail' : 'full')),
  },
})
const pageLoading = useNuxtApp().$pageLoad.loading

// The full-screen graph lives at /map (and its renderer test routes under
// /map/*); everything else scrolls its content.
const isMap = computed(() => route.path === '/map' || route.path.startsWith('/map/'))

// Close the mobile drawer whenever navigation happens.
watch(() => route.path, () => {
  sidebarOpen.value = false
})

// Under the shell breakpoint the sidebar is an off-canvas drawer. Closed, it's slid out of
// view, so it's made inert: otherwise Tab walks through links nobody can see.
// Open, it behaves like a modal: the page beside it is inert, focus moves into
// it, Escape closes it, and closing it by hand returns focus to the menu button.
// (docs/development/accessibility.md, "Overlays and drawers".)
const mobile = useMediaQuery(BELOW_SHELL_QUERY)
const drawerOpen = computed(() => mobile.value && sidebarOpen.value)

function closeDrawer(): void {
  sidebarOpen.value = false
  nextTick(() => document.querySelector<HTMLElement>('.ufo-menu-btn')?.focus())
}

watch(drawerOpen, (open) => {
  if (!open) return
  nextTick(() => document.querySelector<HTMLElement>('#site-sidebar a[href], #site-sidebar button')?.focus())
})

onKeyStroke('Escape', () => {
  if (drawerOpen.value) closeDrawer()
})

// The document itself scrolls, not <main>: iOS only honours a tap on the
// status bar (scroll to top) for the page's own scroller. Scroll
// restoration/reset on navigation is still handled through router.options.ts's
// scrollBehavior (the router's official extension point) rather than an
// ad-hoc page:finish hook — that lets POP (back/forward) restore where the
// reader was, while PUSH still lands at the top. This layout only hands the
// scroller over to that machinery and captures its scroll on the way out
// of each route, since router.options.ts has no "leaving" hook of its own.
const router = useRouter()
onMounted(() => {
  registerScrollContainer(document.scrollingElement as HTMLElement | null)
})
router.beforeEach((to, from) => {
  // A same-path replace (the timeline syncing its filters to the query) isn't
  // leaving the page. Treating it as leaving cancelled a Back restore still in
  // flight and saved the half-restored scroll over the real one.
  if (to.path === from.path && !to.hash) return
  saveOutgoingScroll()
})
</script>

<template>
  <!-- The sidebar and top bar pin themselves with sticky while the document
       scrolls beneath them. -->
  <div class="flex min-h-dvh bg-background">
    <!-- First stop for keyboard users: past the sidebar's long tree. Kept off screen
         with a transform, not sr-only: not-sr-only strips the padding, and a
         shadow utility would replace the global focus ring. -->
    <a
      href="#main-content"
      class="fixed left-3 top-3 z-[100] -translate-y-[200%] rounded-md border border-border bg-background px-4 py-2 font-sans text-sm font-semibold text-foreground focus:translate-y-0"
    >
      Skip to content
    </a>

    <AppSidebar
      id="site-sidebar"
      class="ufo-sidebar"
      :class="{ 'is-open': sidebarOpen }"
      :inert="(mobile && !sidebarOpen) || undefined"
    />
    <!-- Pointer convenience only: Escape and the menu button also close it. -->
    <div v-if="sidebarOpen" class="ufo-scrim" aria-hidden="true" @click="closeDrawer" />

    <div class="relative flex min-w-0 flex-1 flex-col" :inert="drawerOpen || undefined">
      <AppTopBar />

      <!-- The map fills exactly the viewport below the h-14 top bar, so the
           document has nothing to scroll there. -->
      <main
        id="main-content"
        tabindex="-1"
        class="relative focus-visible:shadow-none"
        :class="isMap ? 'h-[calc(100dvh-3.5rem)] overflow-hidden' : 'flex-1'"
      >
        <!-- Hidden while the page loads (main.css, "The page loader"). Not
             positioned, so a page's absolutely placed content (the graph at
             /map) still sits against <main>. -->
        <div class="ufo-page">
          <slot />
        </div>
      </main>
    </div>

    <AppCommandPalette />
    <WikiVideoDock />

    <!-- The app's one loader, and the veil the page unblurs through. Shown
         and hidden by data-page-loading / data-page-revealing on <html>
         (plugins/page-load.ts); pages hold them with usePageReady. -->
    <AppLoadingMark />
    <div class="ufo-reveal-veil" aria-hidden="true" />
    <span class="sr-only" role="status">{{ pageLoading ? 'Loading…' : '' }}</span>
  </div>
</template>

<style>
@reference "../assets/css/main.css";
/* Mobile shell — unlayered so these win over Tailwind's utility layer.
   The shell breakpoint is the --breakpoint-shell theme token. */
.ufo-scrim {
  position: fixed;
  inset: 0;
  z-index: var(--z-scrim);
  background: hsl(var(--overlay) / var(--overlay-opacity));
}

.ufo-menu-btn {
  display: none;
}

/* The drawer is always full width; on desktop the width follows
   --ufo-sidebar-w (main.css), which the rail narrows. */
.ufo-sidebar {
  width: 280px;
}

@media (width < theme(--breakpoint-shell)) {
  .ufo-sidebar {
    position: fixed;
    inset: 0 auto 0 0;
    /* Not above --z-overlay: the theme picker in the drawer opens a popover,
       and at 60 the drawer covered it. */
    z-index: var(--z-drawer);
    transform: translateX(-100%);
    box-shadow: var(--shadow-lg);
    transition: transform var(--dur-base) var(--ease-out);
  }
  .ufo-sidebar.is-open {
    transform: translateX(0);
  }
  .ufo-menu-btn {
    display: inline-flex;
  }
  .ufo-collapse-btn {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ufo-sidebar {
    transition: none !important;
  }
}

@media (width >= theme(--breakpoint-shell)) {
  .ufo-sidebar {
    position: sticky;
    top: 0;
    height: 100dvh;
    width: var(--ufo-sidebar-w);
    transition: width var(--dur-slow) var(--ease-out);
  }
  .ufo-scrim {
    display: none;
  }
}
</style>

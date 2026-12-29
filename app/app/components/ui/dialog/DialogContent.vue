<script setup lang="ts">
import type { DialogContentEmits, DialogContentProps } from "reka-ui"
import type { HTMLAttributes } from "vue"
import { X } from "@lucide/vue"
import { reactiveOmit } from "@vueuse/core"
import {
  DialogClose,
  DialogContent,
  DialogPortal,
  useForwardPropsEmits,
} from "reka-ui"
import { cn } from "@/lib/utils"
import DialogOverlay from "./DialogOverlay.vue"

defineOptions({
  inheritAttrs: false,
})

const props = withDefaults(defineProps<DialogContentProps & { class?: HTMLAttributes["class"], showCloseButton?: boolean, hud?: boolean }>(), {
  showCloseButton: true,
  hud: true,
})
const emits = defineEmits<DialogContentEmits>()

const delegatedProps = reactiveOmit(props, "class", "showCloseButton", "hud")

const forwarded = useForwardPropsEmits(delegatedProps, emits)
</script>

<template>
  <DialogPortal>
    <DialogOverlay />
    <!-- `border-border`: Tailwind v4 defaults an un-coloured `border` to
         currentColor, which on the dark themes drew a near-white (#fafafa)
         hairline around the whole dialog. Name the neutral border token instead —
         the HUD corners below carry the accent. -->
    <DialogContent
      data-slot="dialog-content"
      v-bind="{ ...$attrs, ...forwarded }"
      :class="
        cn(
          'bg-popover data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 fixed top-[50%] left-[50%] z-50 grid w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] gap-4 rounded-lg border border-border p-6 shadow-lg duration-base sm:max-w-lg',
          props.class,
        )"
    >
      <slot />

      <template v-if="hud">
        <span aria-hidden="true" data-slot="dialog-hud" class="pointer-events-none absolute left-[6px] top-[6px] size-[10px] border-l border-t border-primary" />
        <span aria-hidden="true" data-slot="dialog-hud" class="pointer-events-none absolute right-[6px] top-[6px] size-[10px] border-r border-t border-primary" />
        <span aria-hidden="true" data-slot="dialog-hud" class="pointer-events-none absolute bottom-[6px] left-[6px] size-[10px] border-b border-l border-primary" />
        <span aria-hidden="true" data-slot="dialog-hud" class="pointer-events-none absolute right-[6px] bottom-[6px] size-[10px] border-r border-b border-primary" />
      </template>

      <DialogClose
        v-if="showCloseButton"
        data-slot="dialog-close"
        class="data-[state=open]:bg-accent data-[state=open]:text-muted-foreground absolute top-3 right-3 grid size-7 place-items-center rounded-sm opacity-70 outline-hidden transition-opacity duration-fast hover:opacity-100 focus-visible:opacity-100 disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"
      >
        <X aria-hidden="true" />
        <span class="sr-only">Close</span>
      </DialogClose>
    </DialogContent>
  </DialogPortal>
</template>

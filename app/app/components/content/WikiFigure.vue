<script setup lang="ts">
const props = withDefaults(defineProps<{ caption?: string }>(), { caption: '' })
</script>

<template>
  <figure class="my-7">
    <!-- Focusable so a keyboard user can scroll a wide figure sideways. -->
    <div class="overflow-x-auto" tabindex="0" role="region" :aria-label="props.caption || 'Figure'">
      <slot />
    </div>
    <figcaption
      v-if="props.caption"
      class="mt-2.5 font-sans text-[13px] leading-5 text-muted-foreground"
    >
      {{ props.caption }}
    </figcaption>
  </figure>
</template>

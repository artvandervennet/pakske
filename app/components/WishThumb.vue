<script setup lang="ts">
const props = defineProps<{ wish: { id: number, image: string | null } }>()

const study = computed(() => {
  const { first, second, angle } = studyOf(props.wish.id)
  return {
    // The rule shade of a paint: the paints themselves are too close to the page after dark.
    '--study-a': `var(--paint-${first}-rule)`,
    '--study-b': `var(--paint-${second}-rule)`,
    '--study-angle': `${angle}deg`,
  }
})
</script>

<template>
  <img
    v-if="wish.image"
    class="wish-thumb"
    :src="wish.image"
    alt=""
    width="48"
    height="48"
    loading="lazy"
    decoding="async"
  >
  <span v-else class="wish-thumb study" :style="study" aria-hidden="true" />
</template>

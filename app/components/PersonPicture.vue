<script setup lang="ts">
const props = defineProps<{ person: { id: number, picture: string | null } }>()

const study = computed(() => {
  const first = props.person.id % 8
  const second = (first + 3) % 8
  return {
    '--study-a': `var(--paint-${first + 1}-rule)`,
    '--study-b': `var(--paint-${second + 1}-rule)`,
    '--study-angle': `${45 + (props.person.id % 4) * 45}deg`,
  }
})
</script>

<template>
  <img v-if="person.picture" class="person-picture" :src="person.picture" alt="" width="56" height="56" loading="lazy" decoding="async">
  <span v-else class="person-picture study" :style="study" aria-hidden="true" />
</template>

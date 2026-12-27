<script setup lang="ts">
const props = defineProps<{ names: readonly string[], typed: string }>()
const emit = defineEmits<{ pick: [name: string] }>()

const { t } = useI18n()
const MOST = 6
// What is typed narrows them down, and a name that is all there needs no more help.
const shown = computed(() => {
  const typed = plain(props.typed)
  if (props.names.some(name => plain(name) === typed)) return []
  return props.names.filter(name => plain(name).includes(typed)).slice(0, MOST)
})
</script>

<template>
  <div v-if="shown.length" class="giver-chips" role="group" :aria-label="t('got.pick')">
    <!-- The field keeps the focus on a press, or leaving it would save what was half typed. -->
    <button v-for="name in shown" :key="name" type="button" class="giver-chip" @pointerdown.prevent @mousedown.prevent @click="emit('pick', name)">{{ name }}</button>
  </div>
</template>

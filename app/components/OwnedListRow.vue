<script setup lang="ts">
import type { OwnedList } from '#shared/schemas/list'

const props = defineProps<{ list: OwnedList, picking?: boolean, picked?: boolean }>()
defineEmits<{ pick: [on: boolean] }>()

const { t } = useI18n()
const localePath = useLocalePath()
const names = useNames()

const pickId = computed(() => `pick-${props.list.token}`)
const meta = computed(() => {
  const wishes = t('lists.wishes', props.list.wishes)
  return props.list.sharedWith.length ? `${wishes} · ${t('wish.with', { names: names(props.list.sharedWith) })}` : wishes
})
</script>

<template>
  <li class="row" :class="{ picking }">
    <span v-if="picking" class="tick-box">
      <input :id="pickId" type="checkbox" :checked="picked" @change="$emit('pick', ($event.target as HTMLInputElement).checked)">
    </span>
    <label v-if="picking" class="row-pick" :for="pickId">
      <span class="row-title">{{ list.title }}</span>
      <span class="row-meta">{{ meta }}</span>
    </label>
    <template v-else>
      <NuxtLink class="row-title" :to="localePath(`/l/${list.token}`)">{{ list.title }}</NuxtLink>
      <span class="row-meta">{{ meta }}</span>
    </template>
  </li>
</template>

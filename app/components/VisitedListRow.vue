<script setup lang="ts">
import type { OpenedList } from '#shared/schemas/list'

const props = defineProps<{ list: OpenedList, picking?: boolean, picked?: boolean }>()
const emit = defineEmits<{ forget: [token: string], pick: [on: boolean] }>()

const { t } = useI18n()
const localePath = useLocalePath()
const { loggedIn } = useUserSession()
const names = useNames()

const confirm = useTemplateRef('confirm')
async function forget(from: HTMLElement) {
  if (await confirm.value?.ask(from)) emit('forget', props.list.token)
}

const titleId = computed(() => `visited-${props.list.token}`)
const pickId = computed(() => `pick-${props.list.token}`)
const canOpen = computed(() => !props.list.deleted || loggedIn.value)
const group = computed(() => props.list.santa?.[0])
const removable = computed(() => group.value === undefined)
const meta = computed(() => [
  props.list.owners.length ? t('list.owners', { names: names(props.list.owners) }) : '',
  group.value === undefined ? '' : t('santa.listVia', { title: group.value }),
].filter(Boolean).join(' · '))
</script>

<template>
  <li class="row" :class="{ picking }">
    <span v-if="picking" class="tick-box" :aria-hidden="removable ? undefined : 'true'">
      <input v-if="removable" :id="pickId" type="checkbox" :checked="picked" @change="$emit('pick', ($event.target as HTMLInputElement).checked)">
    </span>
    <label v-if="picking && removable" class="row-text" :for="pickId">
      <span class="row-title">{{ list.title }}</span>
      <span v-if="meta" class="row-meta">{{ meta }}</span>
    </label>
    <div v-else class="row-text">
      <NuxtLink v-if="canOpen" :id="titleId" class="row-title" :to="localePath(`/l/${list.token}`)">{{ list.title }}</NuxtLink>
      <span v-else :id="titleId" class="row-title">{{ list.title }}</span>
      <span v-if="meta" class="row-meta">{{ meta }}</span>
    </div>
    <art-tape v-if="list.deleted" :seed="list.token">{{ t('lists.deleted') }}</art-tape>
    <art-button v-if="!picking && removable" variant="quiet" size="s">
      <button type="button" :aria-describedby="titleId" @click="forget($event.currentTarget as HTMLElement)">{{ t('lists.remove') }}</button>
    </art-button>
    <ConfirmDialog
      v-if="!picking && removable"
      ref="confirm"
      :title="t('lists.removeTitle', { title: list.title })"
      :body="t('lists.removeBody', 1)"
      :confirm="t('lists.remove')"
    />
  </li>
</template>

<script setup lang="ts">
import type { SantaGroupRow } from '#shared/schemas/santa'

const props = defineProps<{ group: SantaGroupRow }>()

const { t } = useI18n()
const localePath = useLocalePath()

const meta = computed(() =>
  `${t('santa.rowMembers', { n: props.group.members }, props.group.members)} · ${t(props.group.again ? 'santa.rowAgain' : props.group.drawn ? 'santa.rowDrawn' : 'santa.rowOpen')}`)
</script>

<template>
  <li class="row">
    <NuxtLink class="row-title" :to="localePath(`/s/${group.token}`)">{{ group.title }}</NuxtLink>
    <span class="row-meta">{{ meta }}</span>
  </li>
</template>

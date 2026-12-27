<script setup lang="ts">
import type { GivenIdea } from '#shared/schemas/list'

const props = defineProps<{ idea: GivenIdea }>()
defineEmits<{ mark: [inHand: boolean] }>()

const { t } = useI18n()
const localePath = useLocalePath()

const meta = computed(() => [
  t('ideas.given'),
  props.idea.listTitle,
  ...(props.idea.quantity > 1 ? [t('tick.count', { n: props.idea.quantity })] : []),
].join(' · '))
</script>

<template>
  <li class="row given-row" :class="{ bought: idea.inHand }">
    <WishThumb :wish="idea" />
    <div class="row-text">
      <span v-if="idea.listDeleted" class="row-title">{{ idea.title }}</span>
      <NuxtLink v-else class="row-title" :to="{ path: localePath(`/l/${idea.token}`), hash: `#idea-${idea.id}` }">{{ idea.title }}</NuxtLink>
      <span class="row-meta">{{ meta }}</span>
    </div>
    <span v-if="idea.listDeleted" class="tape" data-pigment="complement">{{ t('lists.deleted') }}</span>
    <BoughtBox :title="idea.title" :checked="idea.inHand" @mark="inHand => $emit('mark', inHand)" />
  </li>
</template>

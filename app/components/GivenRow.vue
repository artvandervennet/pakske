<script setup lang="ts">
import type { GivenWish } from '#shared/schemas/list'

const props = defineProps<{ wish: GivenWish }>()
defineEmits<{ mark: [inHand: boolean] }>()

const { t } = useI18n()
const localePath = useLocalePath()

const meta = computed(() => {
  const { mine, quantity, listTitle } = props.wish
  if (quantity === 1) return listTitle
  const count = quantity === null ? t('tick.count', { n: mine }) : t('tick.countOf', { n: mine, quantity })
  return `${listTitle} · ${count}`
})
</script>

<template>
  <li class="row given-row" :class="{ bought: wish.inHand }">
    <WishThumb :wish="wish" />
    <div class="row-text">
      <NuxtLink class="row-title" :to="{ path: localePath(`/l/${wish.token}`), hash: `#wish-${wish.id}` }">{{ wish.title }}</NuxtLink>
      <span class="row-meta">{{ meta }}</span>
    </div>
    <art-tape v-if="wish.removed" pigment="complement" :seed="`removed-${wish.id}`">{{ t('wish.removed') }}</art-tape>
    <BoughtBox :title="wish.title" :checked="wish.inHand" @mark="inHand => $emit('mark', inHand)" />
  </li>
</template>

<script setup lang="ts">
import type { GivenWish } from '#shared/schemas/list'

const props = defineProps<{ wish: GivenWish }>()
defineEmits<{ mark: [inHand: boolean] }>()

const { t, locale } = useI18n()
const today = useToday()
const localePath = useLocalePath()

const meta = computed(() => {
  const { mine, quantity, listTitle, giveOn, given } = props.wish
  const count = quantity === 1 ? null : quantity === null ? t('tick.count', { n: mine }) : t('tick.countOf', { n: mine, quantity })
  const day = giveOn && t(given ? 'giveDay.given' : 'giveDay.on', { day: shortDay(giveOn, today.value, locale.value) })
  return [listTitle, count, day].filter(Boolean).join(' · ')
})
</script>

<template>
  <li class="row given-row" :class="{ bought: wish.inHand }">
    <WishThumb :wish="wish" />
    <div class="row-text">
      <NuxtLink class="row-title" :to="{ path: localePath(`/l/${wish.token}`), hash: `#wish-${wish.id}` }">{{ wish.title }}</NuxtLink>
      <span class="row-meta">{{ meta }}</span>
    </div>
    <span v-if="wish.removed" class="tape" data-pigment="complement">{{ t('wish.removed') }}</span>
    <BoughtBox :title="wish.title" :checked="wish.inHand" @mark="inHand => $emit('mark', inHand)" />
  </li>
</template>

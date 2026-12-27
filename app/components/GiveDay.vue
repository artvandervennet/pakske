<script setup lang="ts">
import type { BuyerWish } from '#shared/schemas/list'
import type { WishTickState } from '~/composables/useWishTick'

const props = defineProps<{ wish: BuyerWish, tick: WishTickState, owners: string[] }>()

const { t, locale } = useI18n()
const names = useNames()
const id = useId()
const today = useToday()
const { dayFor, choose } = useGiveDay()

const day = computed(() => {
  const chosen = dayFor(props.wish.id)
  return chosen === undefined ? props.wish.giveOn : chosen
})
watch(() => props.wish.giveOn, (saved) => {
  if (dayFor(props.wish.id) === saved) choose(props.wish.id, undefined)
})

const wrong = ref(false)
async function save(next: string | null) {
  wrong.value = false
  choose(props.wish.id, next)
  if (!(await props.tick.resend())) choose(props.wish.id, undefined)
}

const who = computed(() => [...new Set([...props.owners, ...props.wish.sharedWith])])
const hint = computed(() => (who.value.length ? t('giveDay.hint', { names: names(who.value) }, who.value.length) : t('giveDay.hintNobody')))
</script>

<template>
  <p v-if="wish.given && wish.giveOn" class="give-day muted">{{ t('giveDay.given', { day: shortDay(wish.giveOn, today, locale) }) }}</p>
  <div v-else class="give-day field">
    <label :for="`${id}-day`">{{ t('giveDay.label') }}</label>
    <DayField :id="`${id}-day`" :value="day" :min="today" :described-by="`${id}-hint`" :invalid="wrong" @save="save" @wrong="wrong = true" />
    <span :id="`${id}-hint`" :class="wrong ? 'error' : 'give-day-hint'">{{ wrong ? t('giveDay.past') : hint }}</span>
  </div>
</template>

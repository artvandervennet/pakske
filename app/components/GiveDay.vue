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
// An empty date field shows today in some browsers, as if a day was chosen: a button stands in for it.
const picking = ref(false)
const field = useTemplateRef('field')
async function pick() {
  picking.value = true
  await nextTick()
  field.value?.open()
}
async function closed() {
  picking.value = false
  if (day.value) return
  await nextTick()
  document.getElementById(`${id}-day`)?.focus()
}
async function save(next: string | null) {
  wrong.value = false
  choose(props.wish.id, next)
  if (!(await props.tick.resend())) choose(props.wish.id, undefined)
}

const who = computed(() => [...new Set([...props.owners, ...props.wish.sharedWith])])
const hint = computed(() => (who.value.length ? t('giveDay.hint', { names: names(who.value) }, who.value.length) : t('giveDay.hintNobody')))
</script>

<template>
  <p v-if="wish.given && wish.giveOn" class="give-row muted">{{ t('giveDay.given', { day: shortDay(wish.giveOn, today, locale) }) }}</p>
  <div v-else class="give-row">
    <label :for="`${id}-day`">{{ t('giveDay.label') }}</label>
    <button v-if="!day && !picking" :id="`${id}-day`" type="button" class="word-button" :aria-label="`${t('giveDay.label')} ${t('giveDay.pick')}`" :aria-describedby="`${id}-hint`" @click="pick">{{ t('giveDay.pick') }}</button>
    <DayField v-else ref="field" :id="`${id}-day`" :value="day" :min="today" :described-by="`${id}-hint`" :invalid="wrong" @save="save" @wrong="wrong = true" @closed="closed" />
    <span :id="`${id}-hint`" :class="wrong ? 'give-row-hint error' : 'give-row-hint'">{{ wrong ? t('giveDay.past') : hint }}</span>
  </div>
</template>

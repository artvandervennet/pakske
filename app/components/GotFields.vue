<script setup lang="ts">
import type { ReceivedGift } from '#shared/schemas/list'
import type { ReceivedPatchInput } from '#shared/schemas/input'

const props = defineProps<{ gift: ReceivedGift, names?: string[] }>()
const emit = defineEmits<{ save: [change: ReceivedPatchInput] }>()

const { t } = useI18n()
const id = useId()

// Presses in a row go out as one number. What is on the screen is the person's own until the
// gift comes back with another one.
const count = ref(props.gift.quantity)
watch(() => props.gift.quantity, quantity => (count.value = quantity))
const PAUSE = 400
let sending: ReturnType<typeof setTimeout> | undefined
function sendCount() {
  clearTimeout(sending)
  sending = undefined
  if (count.value !== props.gift.quantity) emit('save', { quantity: count.value })
}
function setCount(to: number) {
  if (to < 1 || to > props.gift.most) return
  count.value = to
  clearTimeout(sending)
  sending = setTimeout(sendCount, PAUSE)
}
onBeforeUnmount(() => {
  if (sending) sendCount()
})

const wrong = ref<'receivedOn' | 'useBy' | null>(null)

function saveFrom(event: Event) {
  const from = (event.target as HTMLInputElement).value.trim() || null
  if (from !== props.gift.from) emit('save', { from })
}

function saveDay(field: 'receivedOn' | 'useBy', day: string | null) {
  wrong.value = null
  emit('save', { [field]: day })
}
</script>

<template>
  <div class="got-fields">
    <div class="field">
      <label :for="`${id}-from`">{{ t('got.from') }}</label>
      <input :id="`${id}-from`" type="text" autocomplete="off" enterkeyhint="done" maxlength="60" :value="gift.from ?? ''" :list="names?.length ? `${id}-names` : undefined" @change="saveFrom">
      <datalist v-if="names?.length" :id="`${id}-names`">
        <option v-for="name in names" :key="name" :value="name" />
      </datalist>
    </div>
    <div v-if="gift.most > 1" class="field" role="group" :aria-labelledby="`${id}-many`">
      <span :id="`${id}-many`" class="field-name">{{ t('got.many') }}</span>
      <div class="stepper">
        <button type="button" :aria-label="t('got.less')" :aria-disabled="count <= 1 || undefined" @click="setCount(count - 1)"><AppIcon name="minus" /></button>
        <span class="stepper-count" aria-live="polite">{{ count }}</span>
        <button type="button" :aria-label="t('got.more')" :aria-disabled="count >= gift.most || undefined" @click="setCount(count + 1)"><AppIcon name="plus" /></button>
      </div>
    </div>
    <div v-for="field in (['receivedOn', 'useBy'] as const)" :key="field" class="field">
      <label :for="`${id}-${field}`">{{ t(`got.${field}`) }}</label>
      <DayField :id="`${id}-${field}`" :value="gift[field]" :described-by="wrong === field ? `${id}-wrong` : undefined" :invalid="wrong === field" @save="day => saveDay(field, day)" @wrong="wrong = field" />
      <span v-if="wrong === field" :id="`${id}-wrong`" class="error">{{ t('got.noDay') }}</span>
    </div>
  </div>
</template>

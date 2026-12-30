<script setup lang="ts">
import type { ReceivedGift } from '#shared/schemas/list'
import type { ReceivedPatchInput } from '#shared/schemas/input'

const props = defineProps<{ gift: ReceivedGift }>()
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

const { names, load, used } = useGiverNames()
onMounted(load)
const from = ref(props.gift.from ?? '')
watch(() => props.gift.from, name => (from.value = name ?? ''))
function saveFrom() {
  const name = from.value.trim() || null
  if (name === props.gift.from) return
  if (name) used(name)
  emit('save', { from: name })
}
function pick(name: string) {
  from.value = name
  saveFrom()
}

// Most things don't expire, so this day is asked for only when someone wants to give one.
const withUseBy = ref(props.gift.useBy !== null)
watch(() => props.gift.useBy, day => (withUseBy.value ||= day !== null))
async function addUseBy() {
  withUseBy.value = true
  await nextTick()
  document.getElementById(`${id}-useBy`)?.focus()
}

// Few gifts get a note, so its field waits behind a button too.
const withNote = ref(props.gift.note !== null)
const note = ref(props.gift.note ?? '')
watch(() => props.gift.note, (words) => {
  withNote.value ||= words !== null
  note.value = words ?? ''
})
async function addNote() {
  withNote.value = true
  await nextTick()
  document.getElementById(`${id}-note`)?.focus()
}
function saveNote() {
  const words = note.value.trim() || null
  if (words !== props.gift.note) emit('save', { note: words })
}

function saveDay(field: 'receivedOn' | 'useBy', day: string | null) {
  wrong.value = null
  emit('save', { [field]: day })
}
</script>

<template>
  <div class="gift-fields">
    <div class="gift-who">
      <div class="field">
        <label :for="`${id}-from`">{{ t('got.from') }}</label>
        <input :id="`${id}-from`" v-model="from" type="text" autocomplete="off" enterkeyhint="done" maxlength="60" :placeholder="t('got.namePlaceholder')" @change="saveFrom">
      </div>
      <div v-if="gift.most > 1" class="field" role="group" :aria-label="t('got.many')">
        <span class="field-name" aria-hidden="true">{{ t('got.manyShort') }}</span>
        <div class="stepper framed">
          <button type="button" :aria-label="t('got.less')" :aria-disabled="count <= 1 || undefined" @click="setCount(count - 1)"><AppIcon name="minus" /></button>
          <span class="stepper-count" aria-live="polite">{{ count }}</span>
          <button type="button" :aria-label="t('got.more')" :aria-disabled="count >= gift.most || undefined" @click="setCount(count + 1)"><AppIcon name="plus" /></button>
        </div>
      </div>
      <GiverChips :names="names" :typed="from" @pick="pick" />
    </div>
    <div class="gift-days">
      <template v-for="field in (['receivedOn', 'useBy'] as const)" :key="field">
        <div v-if="field === 'receivedOn' || withUseBy" class="field">
          <label :for="`${id}-${field}`">{{ t(`got.${field}`) }}</label>
          <DayField :id="`${id}-${field}`" :value="gift[field]" :described-by="wrong === field ? `${id}-wrong` : undefined" :invalid="wrong === field" @save="day => saveDay(field, day)" @wrong="wrong = field" />
          <span v-if="wrong === field" :id="`${id}-wrong`" class="error">{{ t('got.noDay') }}</span>
        </div>
        <button v-else type="button" class="gift-add-day" @click="addUseBy"><AppIcon name="plus" />{{ t('got.addUseBy') }}</button>
      </template>
    </div>
    <div v-if="withNote" class="field">
      <label :for="`${id}-note`">{{ t('got.note') }}</label>
      <textarea :id="`${id}-note`" v-model="note" class="gift-note" rows="2" :maxlength="GIFT_NOTE_MAX" :placeholder="t('got.notePlaceholder')" @change="saveNote" />
    </div>
    <button v-else type="button" class="gift-add-day" @click="addNote"><AppIcon name="plus" />{{ t('got.note') }}</button>
  </div>
</template>

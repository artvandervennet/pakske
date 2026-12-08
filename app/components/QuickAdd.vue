<script setup lang="ts">
import type { Drafts } from '#shared/utils/refused-drafts'

const props = defineProps<{
  label: string
  fieldLabel: string
  pending?: boolean
  error?: string
  send?: (title: string) => unknown
  drafts?: Drafts
  place?: string
  describedBy?: string
}>()
const emit = defineEmits<{ add: [title: string] }>()

const id = useId()
const errorId = `${id}-error`
const title = ref('')
const open = ref(false)
const input = useTemplateRef<HTMLInputElement>('input')
const plus = useTemplateRef<HTMLButtonElement>('plus')
// Set from the moment the title is handed over until the parent's request is done. The
// parent's `pending` only arrives with the next render, and a fast second Enter can come
// before that.
const sent = ref(false)
const busy = computed(() => props.pending || sent.value)
const refusal = ref('')
const returned: string[] = []
const dismissed = ref(false)
const shownError = computed(() => (dismissed.value ? '' : props.send ? refusal.value : props.error))
const fieldDescribedBy = computed(() => [props.describedBy, shownError.value ? errorId : undefined].filter(Boolean).join(' ') || undefined)

async function start() {
  open.value = true
  await nextTick()
  input.value?.focus()
  input.value?.scrollIntoView({ block: 'center' })
}

async function close(refocus: boolean) {
  open.value = false
  title.value = ''
  titleRefused.value = false
  returned.length = 0
  dismissed.value = true
  if (!refocus) return
  await nextTick()
  plus.value?.focus()
}

function onKeydown(event: KeyboardEvent) {
  // With an input method (Japanese, Chinese, Korean) Enter and Escape act on the characters
  // being composed. Safari reports that Enter with keyCode 229 instead of isComposing.
  if (event.isComposing || event.keyCode === 229) return
  if (event.key === 'Escape') {
    event.preventDefault()
    if (!busy.value) close(true)
  }
  else if (event.key === 'Enter') {
    event.preventDefault()
    add()
  }
}

function onBlur() {
  if (busy.value) return
  if (title.value.trim()) add()
  else close(false)
}

async function add() {
  if (busy.value) return
  const value = title.value.trim()
  if (!value) return
  dismissed.value = false
  if (props.send) return sendNow(value)
  sent.value = true
  emit('add', value)
  await nextTick()
  if (!props.pending) finish()
}

const titleRefused = ref(false)

function sendNow(value: string) {
  refusal.value = ''
  title.value = returned.shift() ?? ''
  titleRefused.value = title.value !== ''
  if (document.activeElement !== input.value && !title.value) open.value = false
  props.send!(value)
}

useRefusedDraft({
  drafts: () => (props.send ? props.drafts : undefined),
  place: () => props.place,
  take(refused) {
    const last = refused.at(-1)
    if (!last) return
    refusal.value = last.reason
    dismissed.value = false
    const texts = refused.map(one => one.text)
    if (!open.value || !title.value.trim()) {
      title.value = texts.shift() ?? ''
      titleRefused.value = true
      open.value = true
    }
    returned.push(...texts)
  },
  held: () => [...(titleRefused.value && title.value.trim() ? [title.value.trim()] : []), ...returned]
    .map(text => ({ text, reason: refusal.value || lastReason, onField: false })),
})
let lastReason = ''
watch(refusal, (reason) => {
  if (reason) lastReason = reason
})

watch(() => props.pending, (pending) => {
  if (!pending && sent.value) finish()
})

function finish() {
  sent.value = false
  if (props.error) return
  if (document.activeElement === input.value) title.value = ''
  else close(false)
}
</script>

<template>
  <div class="quick-add">
    <button v-if="!open" ref="plus" type="button" class="quick-add-start" :aria-describedby="describedBy" @click="start">
      <span class="quick-add-plus"><AppIcon name="plus" /></span>
      <span class="quick-add-label">{{ label }}</span>
    </button>
    <template v-else>
      <span class="quick-add-plus"><AppIcon name="plus" /></span>
      <label :for="id" class="visually-hidden">{{ fieldLabel }}</label>
      <input
        :id="id"
        ref="input"
        v-model="title"
        type="text"
        autocomplete="off"
        enterkeyhint="done"
        :placeholder="fieldLabel"
        :readonly="busy || undefined"
        :aria-busy="busy || undefined"
        :aria-invalid="shownError ? 'true' : undefined"
        :aria-describedby="fieldDescribedBy"
        @keydown="onKeydown"
        @blur="onBlur"
      >
      <p v-if="shownError" :id="errorId" class="quick-add-error" role="alert">{{ shownError }}</p>
    </template>
  </div>
</template>

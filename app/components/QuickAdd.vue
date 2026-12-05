<script setup lang="ts">
import type { Drafts } from '#shared/utils/refused-drafts'

// The last row of a list: a + that turns into the new row itself. At rest it is a button that
// looks like a row; activated, the row's title is a field with the cursor in it. Enter adds and
// opens the next new row, so several can be typed one after another. Escape, or leaving the
// row empty, brings the + back; leaving it with text adds.
//
// Two ways to add. With `send` the row shows at once: the field empties at Enter, ready for the
// next one. A refused text is kept by the parent in `drafts`, at `place`, and comes back into the
// field with its reason, also when this row was gone when the refusal came (useRefusedDraft);
// when something else is being typed there, it waits until that one is added, so nothing typed
// is lost. A row that goes with a refused text in it gives it back. Without `send` the parent does
// the request on `add` and passes `pending` while it runs and `error` when it failed, and the text
// stays until the request worked.
const props = defineProps<{
  /** What the + says at rest: "Voeg iets toe". */
  label: string
  /** The field's name and placeholder: "Nieuwe wens". */
  fieldLabel: string
  pending?: boolean
  error?: string
  /** Adds at once; a refusal comes back through `drafts`. */
  send?: (title: string) => unknown
  /** Where the parent keeps refused texts (shared/utils/refused-drafts.ts), with `send`. */
  drafts?: Drafts
  /** This row's place in `drafts`. */
  place?: string
  /**
   * The id of what tells this row apart from others with the same words, such as the heading of
   * the group it adds to: a screen reader says it after the + and the field.
   */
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
// With `send`: why the last refused text wasn't added, and the refused texts that wait for the
// field to be free.
const refusal = ref('')
const returned: string[] = []
// A failure the person walked away from (Escape) isn't shown again when the + opens next time.
const dismissed = ref(false)
const shownError = computed(() => (dismissed.value ? '' : props.send ? refusal.value : props.error))
const fieldDescribedBy = computed(() => [props.describedBy, shownError.value ? errorId : undefined].filter(Boolean).join(' ') || undefined)

async function start() {
  open.value = true
  await nextTick()
  input.value?.focus()
  // On a phone the keyboard covers the lower half of the screen.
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
  // A parent that answered at once, without ever being pending, is done already.
  if (!props.pending) finish()
}

// Whether the text in the field is one that came back refused, not one being typed.
const titleRefused = ref(false)

function sendNow(value: string) {
  refusal.value = ''
  // A text that came back waits for its turn in the field.
  title.value = returned.shift() ?? ''
  titleRefused.value = title.value !== ''
  // Left the field (it was added on blur): the + comes back, unless a text waits to be added.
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
  // Escape dismissed them (close), and an Enter sent the one in the field.
  held: () => [...(titleRefused.value && title.value.trim() ? [title.value.trim()] : []), ...returned]
    .map(text => ({ text, reason: refusal.value || lastReason, onField: false })),
})
// The reason of the last refusal, for texts still waiting once the field shows no reason.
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
  // Still in the field (Enter): ready for the next one. Left it: the + comes back.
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

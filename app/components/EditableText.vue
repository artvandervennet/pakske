<script setup lang="ts">
const props = withDefaults(defineProps<{
  value: string
  label: string
  showLabel?: boolean
  save: (text: string, saved: string) => Promise<string | null>
  kind?: 'line' | 'text' | 'url'
  placeholder?: string
  maxlength?: number
  inputmode?: 'decimal'
  overLimit?: string
  instant?: boolean
  failure?: { text: string, reason: string } | null
}>(), { kind: 'line', showLabel: false, placeholder: undefined, maxlength: undefined, inputmode: undefined, overLimit: undefined, instant: false, failure: null })

const emit = defineEmits<{ done: [how: 'enter' | 'escape' | 'blur'] }>()

const id = useId()
const errorId = `${id}-error`
const field = useTemplateRef<HTMLInputElement | HTMLTextAreaElement>('field')

const draft = ref(props.value)
const saved = ref(props.value)
const atFocus = ref(props.value)
const failedText = ref<string | null>(null)
const error = ref('')
const focused = ref(false)
const saving = ref(false)
const sending = ref(0)
let sends = 0

const over = computed(() =>
  props.overLimit !== undefined && props.maxlength !== undefined && cleanText(draft.value, props.kind).length > props.maxlength)
const shownError = computed(() => (over.value ? props.overLimit ?? '' : error.value))
const hardLimit = computed(() => (props.overLimit === undefined ? props.maxlength : undefined))

watch(() => props.value, (value) => {
  saved.value = value
  if (followsSaved({ focused: focused.value, saving: saving.value || sending.value > 0, failed: failedText.value !== null })) {
    draft.value = atFocus.value = value
  }
})

watch(() => props.failure, (failure) => {
  if (!failure) return
  failedText.value = failure.text
  error.value = failure.reason
  if (draft.value === atFocus.value) draft.value = failure.text
}, { immediate: true })

function onFocus() {
  focused.value = true
  atFocus.value = draft.value
}

function onInput() {
  if (props.kind === 'line' && /[\r\n]/.test(draft.value)) draft.value = oneLine(draft.value)
}

function onKeydown(event: KeyboardEvent) {
  // With an input method (Japanese, Chinese, Korean), Enter and Escape act on the characters
  // being composed. Safari reports that Enter with keyCode 229 instead of isComposing.
  if (event.isComposing || event.keyCode === 229) return
  if (event.key === 'Escape') {
    event.preventDefault()
    if (saving.value) escapeAfterSave = true
    else restore()
  }
  else if (event.key === 'Enter') {
    const saves = props.kind !== 'text' || event.ctrlKey || event.metaKey
    if (!saves) return
    event.preventDefault()
    commit('enter')
  }
}

function restore() {
  draft.value = atFocus.value = saved.value
  failedText.value = null
  error.value = ''
  emit('done', 'escape')
}

let again: 'enter' | 'blur' | null = null
let escapeAfterSave = false

async function commit(how: 'enter' | 'blur') {
  if (saving.value) {
    again = how
    return
  }
  const action = commitAction({ draft: draft.value, atFocus: atFocus.value, failedText: failedText.value }, how)
  if (action === 'keep') return
  if (action === 'adopt') {
    draft.value = atFocus.value = saved.value
    emit('done', how)
    return
  }
  if (over.value) {
    failedText.value = draft.value
    error.value = ''
    return
  }
  if (props.instant) return sendNow(how)
  saving.value = true
  const sent = draft.value
  const reason = await props.save(sent, saved.value)
  saving.value = false
  const changedMeanwhile = draft.value !== sent
  if (reason) {
    failedText.value = sent
    error.value = reason
  }
  else {
    failedText.value = null
    error.value = ''
    saved.value = cleanText(sent, props.kind)
    if (!changedMeanwhile) {
      atFocus.value = sent
      if (!focused.value) draft.value = atFocus.value = saved.value
    }
  }
  const next = again
  again = null
  if (escapeAfterSave) {
    escapeAfterSave = false
    return restore()
  }
  if (next && changedMeanwhile) return commit(next)
  if (!reason) emit('done', how)
}

async function sendNow(how: 'enter' | 'blur') {
  const sent = draft.value
  const before = saved.value
  const turn = ++sends
  failedText.value = null
  error.value = ''
  saved.value = cleanText(sent, props.kind)
  atFocus.value = sent
  if (!focused.value) draft.value = atFocus.value = saved.value
  sending.value++
  emit('done', how)
  const reason = await props.save(sent, before)
  sending.value--
  if (!reason || turn !== sends) return
  saved.value = props.value
  failedText.value = sent
  error.value = reason
  if (draft.value === cleanText(sent, props.kind)) draft.value = sent
}

// A field that goes away while it has the focus (the link turning back into a link after
// Enter) loses the focus on the way out; that is not someone leaving it with a change.
let leaving = false
onBeforeUnmount(() => {
  leaving = true
})

function onBlur() {
  focused.value = false
  if (!leaving) commit('blur')
}

function onAreaClick(event: MouseEvent) {
  if (event.target === event.currentTarget || (event.target as Element).classList.contains('inline-field-line')) field.value?.focus()
}

defineExpose({
  focus: (select = false) => {
    field.value?.focus()
    if (select) field.value?.select()
  },
  save: () => commit('enter'),
  cancel: () => (saving.value ? (escapeAfterSave = true) : restore()),
})
</script>

<template>
  <div class="inline-field" @click="onAreaClick">
    <label v-if="showLabel" :for="id" class="wish-label">{{ label }}</label>
    <div class="inline-field-line">
      <label v-if="!showLabel" :for="id" class="visually-hidden">{{ label }}</label>
      <input
        v-if="kind === 'url'"
        :id="id"
        ref="field"
        v-model="draft"
        class="inline-edit"
        type="url"
        inputmode="url"
        autocomplete="off"
        autocapitalize="none"
        autocorrect="off"
        spellcheck="false"
        enterkeyhint="done"
        :placeholder="placeholder"
        :maxlength="hardLimit"
        :aria-invalid="shownError ? 'true' : undefined"
        :aria-describedby="shownError ? errorId : undefined"
        :aria-busy="saving || undefined"
        @focus="onFocus"
        @blur="onBlur"
        @keydown="onKeydown"
      >
      <textarea
        v-else
        :id="id"
        ref="field"
        v-model="draft"
        class="inline-edit"
        :class="kind"
        rows="1"
        autocomplete="off"
        :enterkeyhint="kind === 'line' ? 'done' : 'enter'"
        :inputmode="inputmode"
        :placeholder="placeholder"
        :maxlength="hardLimit"
        :aria-invalid="shownError ? 'true' : undefined"
        :aria-describedby="shownError ? errorId : undefined"
        :aria-busy="saving || undefined"
        @focus="onFocus"
        @blur="onBlur"
        @keydown="onKeydown"
        @input="onInput"
      />
      <slot />
    </div>
    <p v-if="shownError" :id="errorId" class="inline-field-error" role="alert">{{ shownError }}</p>
  </div>
</template>

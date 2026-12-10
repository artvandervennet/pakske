<script setup lang="ts">
import type { SkippedPerson } from '#shared/schemas/list'
import { plain } from '#shared/utils/giving'

// The field for a name is a search too, over the people who were taken off and nobody else:
// they come up while their name is typed, to be put back. Each handler answers whether it
// worked; what was typed stays when it didn't.
const props = defineProps<{
  removed: SkippedPerson[]
  error: string
  add: (name: string) => Promise<boolean>
  back: (person: SkippedPerson) => Promise<boolean>
}>()
const emit = defineEmits<{ closed: [] }>()

type Option = { person: SkippedPerson } | { person: null }

const { t } = useI18n()
const id = useId()
const listId = `${id}-options`
const errorId = `${id}-error`
const optionId = (at: number) => `${id}-option-${at}`

const open = ref(false)
const query = ref('')
const busy = ref(false)
const active = ref(-1)
const input = useTemplateRef<HTMLInputElement>('input')
const plus = useTemplateRef<HTMLButtonElement>('plus')

// Said for a screen reader: the focus stays in the field, and the new line is elsewhere.
const said = ref('')
const typed = computed(() => query.value.trim())
const options = computed<Option[]>(() => {
  const wanted = plain(query.value)
  if (!wanted) return []
  return [...props.removed.filter(person => plain(person.name).includes(wanted)).map(person => ({ person })), { person: null }]
})
// Nothing is picked until an arrow key picks it, so Enter adds what was typed. Someone taken
// off whose name is typed in full is the exception: Enter puts that person back.
watch(options, (all) => {
  active.value = all.findIndex(option => option.person && plain(option.person.name) === plain(query.value))
})

async function start() {
  open.value = true
  await nextTick()
  input.value?.focus()
  input.value?.scrollIntoView({ block: 'center' })
}

async function close(refocus: boolean) {
  open.value = false
  query.value = ''
  said.value = ''
  emit('closed')
  if (!refocus) return
  await nextTick()
  plus.value?.focus()
}

async function pick(option: Option | undefined) {
  if (busy.value) return
  const name = typed.value
  if (!option && !name) return
  busy.value = true
  const done = await (option?.person ? props.back(option.person) : props.add(name))
  busy.value = false
  if (!done) return
  // A name that has a line already takes the focus there: the field closes behind it.
  if (document.activeElement !== input.value) return close(false)
  query.value = ''
  said.value = option?.person ? t('home.personBack', { name: option.person.name }) : t('home.personAdded', { name })
}

function onKeydown(event: KeyboardEvent) {
  // With an input method (Japanese, Chinese, Korean) Enter and Escape act on the characters
  // being composed. Safari reports that Enter with keyCode 229 instead of isComposing.
  if (event.isComposing || event.keyCode === 229) return
  const count = options.value.length
  if (event.key === 'Escape') {
    event.preventDefault()
    if (!busy.value) close(true)
  }
  else if (event.key === 'Enter') {
    event.preventDefault()
    pick(options.value[active.value])
  }
  else if (event.key === 'ArrowDown' && count) {
    event.preventDefault()
    active.value = (active.value + 1) % count
  }
  else if (event.key === 'ArrowUp' && count) {
    event.preventDefault()
    active.value = active.value <= 0 ? count - 1 : active.value - 1
  }
}

// A press on an option must not close the field under it: the mouse's press is stopped
// before it moves the focus, and a touch that moves it anyway is waited for. A press that
// ends without picking anything lets go a moment later, so the field doesn't stay held open.
const pressing = ref(false)
function onBlur() {
  if (busy.value || pressing.value) return
  close(false)
}
async function press(option: Option) {
  pressing.value = false
  input.value?.focus()
  await pick(option)
}
function letGoSoon() {
  setTimeout(letGo, 400)
}
function letGo() {
  if (!pressing.value) return
  pressing.value = false
  if (document.activeElement !== input.value) close(false)
}
</script>

<template>
  <div class="quick-add given-add">
    <button v-if="!open" ref="plus" type="button" class="quick-add-start" @click="start">
      <span class="quick-add-plus"><AppIcon name="plus" /></span>
      <span class="quick-add-label">{{ t('home.personAdd') }}</span>
    </button>
    <template v-else>
      <span class="quick-add-plus"><AppIcon name="plus" /></span>
      <label :for="id" class="visually-hidden">{{ t('home.toFindName') }}</label>
      <input
        :id="id"
        ref="input"
        v-model="query"
        type="text"
        role="combobox"
        autocomplete="off"
        autocapitalize="words"
        enterkeyhint="done"
        maxlength="60"
        :placeholder="t('home.toFindName')"
        aria-autocomplete="list"
        :aria-expanded="options.length ? 'true' : 'false'"
        :aria-controls="options.length ? listId : undefined"
        :aria-activedescendant="active >= 0 ? optionId(active) : undefined"
        :readonly="busy || undefined"
        :aria-busy="busy || undefined"
        :aria-invalid="error ? 'true' : undefined"
        :aria-describedby="error ? errorId : undefined"
        @keydown="onKeydown"
        @blur="onBlur"
      >
      <ul v-if="options.length" :id="listId" class="given-options" role="listbox" :aria-label="t('home.personOptions')">
        <li
          v-for="(option, at) in options"
          :id="optionId(at)"
          :key="option.person ? option.person.id : 'new'"
          role="option"
          class="given-option"
          :class="{ new: !option.person }"
          :aria-selected="at === active ? 'true' : 'false'"
          @mousedown.prevent
          @pointerdown="pressing = true"
          @pointerup="letGoSoon"
          @pointercancel="letGo"
          @pointerleave="$event.pointerType === 'mouse' && letGo()"
          @click="press(option)"
        >
          <template v-if="option.person">
            <span class="given-option-name">{{ option.person.name }}</span>
            <span class="given-option-note">{{ t('home.personRemoved') }}</span>
          </template>
          <template v-else>{{ t('home.personNew', { name: typed }) }}</template>
        </li>
      </ul>
      <p v-if="error" :id="errorId" class="quick-add-error" role="alert">{{ error }}</p>
      <p class="visually-hidden" role="status">{{ said }}</p>
    </template>
  </div>
</template>

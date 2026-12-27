<script setup lang="ts">
import type { ListSection } from '#shared/schemas/list'
import { MAX_SECTIONS } from '#shared/utils/list-layout'

type SectionChoice = { section: number | null } | { title: string }

const { t } = useI18n()
const id = useId()
const NONE = 'none'
const NEW = 'new'

const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const field = useTemplateRef<HTMLInputElement>('field')
const sections = ref<ListSection[]>([])
const count = ref(0)
const choice = ref('')
const name = ref('')
const nameError = ref('')
let answer: ((chosen: SectionChoice | null) => void) | null = null
const full = computed(() => sections.value.length >= MAX_SECTIONS)

async function ask(listSections: ListSection[], n: number): Promise<SectionChoice | null> {
  if (!dialog.value) return null
  answer?.(null)
  sections.value = listSections
  count.value = n
  choice.value = listSections[0] ? String(listSections[0].id) : NEW
  name.value = ''
  nameError.value = ''
  await nextTick()
  dialog.value.showModal()
  ;(field.value ?? dialog.value.querySelector<HTMLInputElement>('input:checked'))?.focus()
  return new Promise((resolve) => {
    answer = resolve
  })
}

async function pickNew() {
  await nextTick()
  field.value?.focus()
}

function chosen(): SectionChoice | null {
  if (choice.value === NONE) return { section: null }
  if (choice.value !== NEW) return { section: Number(choice.value) }
  const title = cleanText(name.value, 'line')
  return title ? { title } : null
}

function onSubmit(event: SubmitEvent) {
  if ((event.submitter as HTMLButtonElement | null)?.value !== 'put' || chosen()) return
  event.preventDefault()
  nameError.value = t('listEdit.newSectionNameMissing')
  field.value?.focus()
}

// Enter in the name's field means the dialog's own button, not the first one in the form.
function onEnter() {
  dialog.value?.querySelector<HTMLFormElement>('form')?.requestSubmit(dialog.value.querySelector<HTMLButtonElement>('button[value="put"]'))
}

function onClose() {
  // Escape sets no value, and browsers differ on whether it clears the last one: reset it.
  const value = dialog.value?.returnValue
  if (dialog.value) dialog.value.returnValue = ''
  answer?.(value === 'put' ? chosen() : null)
  answer = null
}

defineExpose({ ask })
</script>

<template>
  <dialog ref="dialog" class="dialog" :aria-labelledby="`${id}-title`" @close="onClose">
    <h2 :id="`${id}-title`">{{ t('listEdit.putTitle', { n: count }, count) }}</h2>
    <fieldset class="list-chooser">
      <legend class="list-chooser-legend">{{ t('listEdit.putWhich') }}</legend>
      <div class="list-chooser-options">
        <label v-for="section in sections" :key="section.id" class="list-chooser-option">
          <input v-model="choice" type="radio" :name="id" :value="String(section.id)">
          <span>{{ section.title }}</span>
        </label>
        <label class="list-chooser-option">
          <input v-model="choice" type="radio" :name="id" :value="NONE">
          <span>{{ t('listEdit.noSection') }}</span>
        </label>
        <label class="list-chooser-option list-chooser-new">
          <input
            v-model="choice"
            type="radio"
            :name="id"
            :value="NEW"
            :disabled="full || undefined"
            :aria-describedby="full ? `${id}-full` : undefined"
            @change="pickNew"
          >
          <span>{{ t('listEdit.newSection') }}</span>
        </label>
      </div>
      <p v-if="full" :id="`${id}-full`" class="list-chooser-full">{{ t('errors.section_limit') }}</p>
      <input
        v-if="choice === NEW"
        ref="field"
        v-model="name"
        type="text"
        class="inline-edit list-chooser-name"
        autocomplete="off"
        enterkeyhint="done"
        maxlength="80"
        :aria-label="t('listEdit.newSectionName')"
        :placeholder="t('listEdit.newSectionName')"
        :aria-invalid="nameError ? 'true' : undefined"
        :aria-describedby="nameError ? `${id}-error` : undefined"
        @input="nameError = ''"
        @keydown.enter.prevent="onEnter"
      >
      <p v-if="nameError" :id="`${id}-error`" class="inline-field-error" role="alert">{{ nameError }}</p>
    </fieldset>
    <form method="dialog" class="actions" @submit="onSubmit">
      <artui-button>
        <button data-variant="secondary" type="submit" value="cancel">{{ t('listEdit.deleteCancel') }}</button>
      </artui-button>
      <artui-button>
        <button type="submit" value="put">{{ t('listEdit.putConfirm') }}</button>
      </artui-button>
    </form>
    <DialogClose />
  </dialog>
</template>

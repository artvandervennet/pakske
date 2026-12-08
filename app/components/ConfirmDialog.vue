<script setup lang="ts">
defineProps<{ title: string, body: string, confirm: string }>()

const { t } = useI18n()
const id = useId()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
let answer: ((yes: boolean) => void) | null = null
let asker: HTMLElement | null = null

function ask(from: HTMLElement | null): Promise<boolean> {
  if (!dialog.value) return Promise.resolve(false)
  answer?.(false)
  asker = from
  dialog.value.showModal()
  return new Promise((resolve) => {
    answer = resolve
  })
}

function onClose() {
  // Escape sets no value, and browsers differ on whether it clears the last one: reset it.
  const yes = dialog.value?.returnValue === 'confirm'
  if (dialog.value) dialog.value.returnValue = ''
  // Safari doesn't focus a button that is clicked, so the dialog has nothing to give the focus back to by itself.
  if (!yes) asker?.focus()
  answer?.(yes)
  answer = null
}

defineExpose({ ask })
</script>

<template>
  <dialog ref="dialog" class="dialog" :aria-labelledby="`${id}-title`" :aria-describedby="`${id}-text`" @close="onClose">
    <h2 :id="`${id}-title`">{{ title }}</h2>
    <p :id="`${id}-text`">{{ body }}</p>
    <form method="dialog" class="actions">
      <art-button variant="secondary">
        <button value="cancel" autofocus>{{ t('list.deleteCancel') }}</button>
      </art-button>
      <art-button class="danger">
        <button value="confirm">{{ confirm }}</button>
      </art-button>
    </form>
  </dialog>
</template>

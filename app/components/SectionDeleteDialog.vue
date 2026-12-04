<script setup lang="ts">
// The question before a group is deleted, in an owner's edit mode. It names the group and says
// that its wishes stay on the list. ask() opens it and resolves when it closes: true to delete.
// Cancel has the focus, so Enter or a stray tap changes nothing.
const { t } = useI18n()

const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const title = ref('')
let answer: ((yes: boolean) => void) | null = null

async function ask(sectionTitle: string): Promise<boolean> {
  if (!dialog.value) return false
  answer?.(false)
  title.value = sectionTitle
  // The heading names the group; let it render first, so the dialog opens with the right name.
  await nextTick()
  dialog.value.showModal()
  return new Promise((resolve) => {
    answer = resolve
  })
}

function onClose() {
  // Escape sets no value, and browsers differ on whether it clears the last one: reset it.
  const choice = dialog.value?.returnValue
  if (dialog.value) dialog.value.returnValue = ''
  answer?.(choice === 'delete')
  answer = null
}

defineExpose({ ask })
</script>

<template>
  <dialog ref="dialog" class="dialog" aria-labelledby="section-delete-title" aria-describedby="section-delete-text" @close="onClose">
    <h2 id="section-delete-title">{{ t('listEdit.deleteSectionTitle', { title }) }}</h2>
    <p id="section-delete-text">{{ t('listEdit.deleteSectionBody') }}</p>
    <form method="dialog" class="actions">
      <art-button variant="secondary">
        <button value="cancel" autofocus>{{ t('listEdit.deleteCancel') }}</button>
      </art-button>
      <art-button class="danger">
        <button value="delete">{{ t('listEdit.deleteSectionConfirm') }}</button>
      </art-button>
    </form>
  </dialog>
</template>

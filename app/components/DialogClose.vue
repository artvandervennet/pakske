<script setup lang="ts">
const { t } = useI18n()

/** Closes without an answer, like Escape. It stands last in the dialog, so opening one still
    focuses the safe answer and not this. */
function close(event: MouseEvent) {
  const dialog = (event.currentTarget as HTMLElement).closest('dialog')
  if (!dialog) return
  dialog.returnValue = ''
  dialog.close()
}
</script>

<template>
  <button type="button" class="icon-button dialog-close" :aria-label="t('share.close')" @click="close">
    <AppIcon name="close" />
  </button>
</template>

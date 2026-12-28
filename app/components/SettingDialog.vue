<script setup lang="ts">
// A setting that shows what it is now, and opens a dialog to change it.
defineProps<{ label: string, title: string, value?: string }>()
/** Before it opens: the form starts afresh, without what was typed or said the time before. */
const emit = defineEmits<{ opening: [] }>()

const { t } = useI18n()
const id = useId()
const row = useTemplateRef<HTMLButtonElement>('row')
const dialog = useTemplateRef<HTMLDialogElement>('dialog')

function show() {
  if (!dialog.value?.open) dialog.value?.showModal()
}

async function onPress() {
  emit('opening')
  await nextTick()
  show()
}

defineExpose({ show, close: () => dialog.value?.close() })
</script>

<template>
  <li class="setting">
    <button ref="row" type="button" class="setting-row" aria-haspopup="dialog" @click="onPress">
      <span class="setting-text">
        <span class="setting-name">{{ label }}</span>
        <span v-if="value" class="setting-value">{{ value }}</span>
      </span>
      <span class="setting-change">{{ t('settings.change') }}</span>
    </button>
    <!-- Safari doesn't focus a button that is clicked, so the dialog has nothing to give the focus back to by itself. -->
    <dialog ref="dialog" class="dialog" :aria-labelledby="`${id}-title`" @close="row?.focus()">
      <h2 :id="`${id}-title`">{{ title }}</h2>
      <slot />
      <DialogClose />
    </dialog>
  </li>
</template>

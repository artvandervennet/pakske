<script setup lang="ts">
import type { TickQuestion } from '#shared/utils/wish-tick'

const { t } = useI18n()

const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const title = ref('')
const question = ref<TickQuestion>('forget')
let answer: ((goOn: boolean) => void) | null = null

async function ask(wishTitle: string, about: TickQuestion): Promise<boolean> {
  if (!dialog.value) return false
  answer?.(false)
  title.value = wishTitle
  question.value = about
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
  answer?.(choice === 'continue')
  answer = null
}

defineExpose({ ask })
</script>

<template>
  <dialog ref="dialog" class="dialog" aria-labelledby="tick-warning-title" aria-describedby="tick-warning-text" @close="onClose">
    <h2 id="tick-warning-title">{{ t(`tick.${question}Title`, { title }) }}</h2>
    <p id="tick-warning-text">{{ t(`tick.${question}`) }}</p>
    <form method="dialog" class="actions">
      <artui-button>
        <button data-variant="secondary" type="submit" value="cancel" autofocus>{{ t('tick.cancel') }}</button>
      </artui-button>
      <artui-button>
        <button type="submit" value="continue">{{ t(`tick.${question}Yes`) }}</button>
      </artui-button>
    </form>
    <DialogClose />
  </dialog>
</template>

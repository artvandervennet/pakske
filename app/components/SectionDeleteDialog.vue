<script setup lang="ts">
interface SectionDeleteChoice { withWishes: boolean, clearForBuyers: boolean }

const { t } = useI18n()
const id = useId()

const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const title = ref('')
const count = ref(0)
const elsewhere = ref(false)
const withWishes = ref(false)
const clearForBuyers = ref(false)
let answer: ((choice: SectionDeleteChoice | null) => void) | null = null

async function ask(sectionTitle: string, wishes = 0, alsoElsewhere = false): Promise<SectionDeleteChoice | null> {
  if (!dialog.value) return null
  answer?.(null)
  title.value = sectionTitle
  count.value = wishes
  elsewhere.value = alsoElsewhere
  withWishes.value = false
  clearForBuyers.value = false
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
  const dropping = withWishes.value && count.value > 0
  answer?.(choice === 'delete' ? { withWishes: dropping, clearForBuyers: dropping && clearForBuyers.value } : null)
  answer = null
}

defineExpose({ ask })
</script>

<template>
  <dialog ref="dialog" class="dialog" aria-labelledby="section-delete-title" aria-describedby="section-delete-text" @close="onClose">
    <h2 id="section-delete-title">{{ t('listEdit.deleteSectionTitle', { title }) }}</h2>
    <p id="section-delete-text">
      {{ withWishes && count ? t('listEdit.deleteSectionBodyDrop', count) : t('listEdit.deleteSectionBody') }}
      <template v-if="withWishes && count && elsewhere">{{ t('listEdit.deleteBodyElsewhere') }}</template>
    </p>
    <fieldset v-if="count" class="list-chooser">
      <legend class="list-chooser-legend">{{ t('listEdit.deleteSectionWishes', { n: count }, count) }}</legend>
      <div class="list-chooser-options">
        <label class="list-chooser-option">
          <input v-model="withWishes" type="radio" :name="id" :value="false">
          <span>{{ t('listEdit.deleteSectionKeep', count) }}</span>
        </label>
        <label class="list-chooser-option">
          <input v-model="withWishes" type="radio" :name="id" :value="true">
          <span>{{ t('listEdit.deleteSectionDrop', count) }}</span>
        </label>
      </div>
    </fieldset>
    <KeptForBuyers v-if="withWishes && count" v-model="clearForBuyers" :several="count > 1" />
    <form method="dialog" class="actions">
      <artui-button>
        <button data-variant="secondary" type="submit" value="cancel" autofocus>{{ t('listEdit.deleteCancel') }}</button>
      </artui-button>
      <artui-button class="danger">
        <button type="submit" value="delete">{{ withWishes && count ? t('listEdit.deleteSectionConfirmDrop') : t('listEdit.deleteSectionConfirm') }}</button>
      </artui-button>
    </form>
    <DialogClose />
  </dialog>
</template>

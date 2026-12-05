<script setup lang="ts">
// The question before a group is deleted, in an owner's edit mode. It names the group. A group
// with wishes asks what happens to them: they stay on the list without a group (the default), or
// they are deleted too, the way deleting them in edit mode does, with the same choice to make them
// gone for buyers at once (KeptForBuyers). The sentence and the button say what the choice does.
// ask() opens it and resolves when it closes: what to do, or null to keep the group.
// Cancel has the focus, so Enter or a stray tap changes nothing.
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

/** `wishes` is how many wishes are in the group; `elsewhere`, whether one is on another list too. */
async function ask(sectionTitle: string, wishes = 0, alsoElsewhere = false): Promise<SectionDeleteChoice | null> {
  if (!dialog.value) return null
  answer?.(null)
  title.value = sectionTitle
  count.value = wishes
  elsewhere.value = alsoElsewhere
  // Every delete starts from keeping the wishes, and from the usual wait for buyers.
  withWishes.value = false
  clearForBuyers.value = false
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
      <art-button variant="secondary">
        <button value="cancel" autofocus>{{ t('listEdit.deleteCancel') }}</button>
      </art-button>
      <art-button class="danger">
        <button value="delete">{{ withWishes && count ? t('listEdit.deleteSectionConfirmDrop') : t('listEdit.deleteSectionConfirm') }}</button>
      </art-button>
    </form>
  </dialog>
</template>

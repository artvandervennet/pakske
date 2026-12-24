<script setup lang="ts">
import type { SheetPerson } from './SheetPeople.vue'

const props = defineProps<{
  title: string
  path: string | null
  text?: string
  note?: string
  feed?: string | null
  people?: SheetPerson[]
  peopleLabel?: string
  busy?: Set<number>
  done?: Set<number>
  error?: string
  status?: string
}>()
defineEmits<{ pick: [person: SheetPerson] }>()

const { t } = useI18n()
const id = useId()

const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const heading = useTemplateRef<HTMLElement>('heading')
// What opened the sheet, to give the focus back to: a browser only does that by itself when
// that control had the focus, and Safari doesn't give a button the focus on a click.
let opener: HTMLElement | null = null
// Whether the person is on the keyboard: they came to the opener with it, or pressed a key in
// the sheet. Only then does the focus that goes back show its outline (handFocus). What has the
// focus when the sheet closes can't say: a phone gives a tap's focus to the page's main part,
// and the browser hands that back with the outline on.
let byKeyboard = false
const canShare = ref(false)
onMounted(() => {
  canShare.value = typeof navigator.share === 'function'
})

function open(from?: HTMLElement | null) {
  if (!dialog.value || dialog.value.open) return
  opener = from ?? null
  dialog.value.showModal()
  byKeyboard = from ? from.matches(':focus-visible') : keyboardFocus()
  handFocus(heading.value, byKeyboard)
}

function whenReady(event: Event) {
  if (props.path) return
  event.preventDefault()
  event.stopPropagation()
}

function onClick(event: MouseEvent) {
  if (event.target === dialog.value) dialog.value?.close()
}

defineExpose({ open, close: () => dialog.value?.close(), isOpen: () => !!dialog.value?.open })
</script>

<template>
  <dialog ref="dialog" class="dialog sheet" :aria-labelledby="`${id}-title`" :aria-describedby="note ? `${id}-note` : undefined" @click="onClick" @keydown="byKeyboard = true" @close="handFocus(opener, byKeyboard)">
    <div class="sheet-body">
      <div class="sheet-head">
        <h2 :id="`${id}-title`" ref="heading" tabindex="-1">{{ title }}</h2>
        <button type="button" class="icon-button" :aria-label="t('share.close')" @click="dialog?.close()">
          <AppIcon name="close" />
        </button>
      </div>
      <p v-if="note" :id="`${id}-note`" class="switch-hint">{{ note }}</p>

      <SheetPeople v-if="people?.length" :people="people" :busy="busy" :done="done" :aria-label="peopleLabel" @pick="$emit('pick', $event)" />

      <artui-share class="sheet-action" copy-only :url="path ?? ''" :copied-label="t('share.copied')" :manual-label="t('share.manual')">
        <artui-button>
          <button data-variant="secondary" type="button" :aria-disabled="path ? undefined : 'true'" @click="whenReady">
            <span class="wordings">
              <span data-artui-wording="copy"><AppIcon name="link" />{{ t('share.copy') }}</span>
              <span data-artui-wording="copied"><AppIcon name="check" />{{ t('share.copiedShort') }}</span>
            </span>
          </button>
        </artui-button>
      </artui-share>

      <artui-share v-if="canShare" class="sheet-action" :url="path ?? ''" :text="text" :copied-label="t('share.copied')" :manual-label="t('share.manual')">
        <artui-button>
          <button data-variant="secondary" type="button" :aria-disabled="path ? undefined : 'true'" @click="whenReady">
            <AppIcon name="share" />{{ t('share.more') }}
          </button>
        </artui-button>
      </artui-share>

      <artui-share v-if="feed" class="sheet-action" copy-only :url="feed" :copied-label="t('share.feedCopied')" :manual-label="t('share.feedManual')">
        <artui-button>
          <button data-variant="secondary" type="button">
            <span class="wordings">
              <span data-artui-wording="copy"><AppIcon name="feed" />{{ t('share.feed') }}</span>
              <span data-artui-wording="copied"><AppIcon name="check" />{{ t('share.copiedShort') }}</span>
            </span>
          </button>
        </artui-button>
      </artui-share>

      <p v-if="error" class="form-message" role="alert">{{ error }}</p>
      <p class="visually-hidden" role="status">{{ status }}</p>
    </div>
  </dialog>
</template>

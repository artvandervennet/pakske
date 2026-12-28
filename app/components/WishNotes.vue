<script setup lang="ts">
import type { BuyerWish } from '#shared/schemas/list'

const props = defineProps<{ wish: BuyerWish, token: string, hiddenFrom: string[] }>()
defineEmits<{ changed: [] }>()

const { t, locale } = useI18n()
const names = useNames()
const { parse } = useApiError()
const body = ref('')
// An empty field on every wish asks for something nobody came for: it opens at a press.
const writing = ref(false)
const fieldId = computed(() => `note-${props.wish.id}`)
const hint = computed(() => props.hiddenFrom.length
  ? t('notes.hint', { names: names(props.hiddenFrom) }, props.hiddenFrom.length)
  : undefined)
const emptyHint = computed(() => [t('notes.forOthers'), hint.value].filter(Boolean).join(' · '))

const changes = injectListChanges()
const refusal = ref<{ reason: string, onField: boolean } | null>(null)
const { form, pending, message, errors, run } = useForm(async () => {
  const text = body.value
  if (!text.trim()) {
    await $fetch(`/api/lists/${props.token}/wishes/${props.wish.id}/notes`, { method: 'POST', body: { body: text } })
    return
  }
  body.value = ''
  refusal.value = null
  void changes.addNote(props.wish.id, text, props.wish.title)
  await stop()
})

useRefusedDraft({
  drafts: () => changes.drafts,
  place: () => `notes:${props.wish.id}`,
  take(refused) {
    const last = refused.at(-1)
    if (!last) return
    refusal.value = { reason: last.reason, onField: last.onField }
    message.value = last.onField ? '' : last.reason
    errors.value = last.onField ? { body: last.reason } : {}
    writing.value = true
    body.value = aboveTyped(refused.map(one => one.text), body.value)
  },
  held: () => (refusal.value && body.value.trim() ? [{ text: body.value, ...refusal.value, about: props.wish.title }] : []),
})

const root = useTemplateRef<HTMLElement>('root')
const writeButton = useTemplateRef<HTMLButtonElement>('writeButton')
async function write() {
  writing.value = true
  await nextTick()
  document.getElementById(fieldId.value)?.focus()
}
async function stop() {
  writing.value = false
  await nextTick()
  writeButton.value?.focus()
}
function cancel() {
  body.value = ''
  message.value = ''
  errors.value = {}
  refusal.value = null
  void stop()
}
const edits = useCommentEdit(() => root.value, (id, text) => changes.editNote(props.wish.id, id, text))
const confirm = useTemplateRef('confirm')
async function remove(id: string, from: HTMLElement) {
  if (!await confirm.value?.ask(from)) return
  message.value = ''
  const failed = changes.removeNote(props.wish.id, id)
  const row = root.value?.closest('.wish-row')
  await nextTick()
  if (!document.activeElement || document.activeElement === document.body) row?.querySelector<HTMLElement>('.wish-fold')?.focus()
  const failure = await failed
  if (failure !== null) message.value = parse(failure).message
}
</script>

<template>
  <div ref="root" class="wish-notes">
    <!-- Without notes the button says it all, so the heading is only there to be heard. -->
    <div class="wish-notes-head" :class="{ 'visually-hidden': !wish.notes.length && !writing }">
      <h4 :id="`${fieldId}-title`" class="wish-label">{{ t('notes.titleOthers') }}</h4>
      <p v-if="hint" :id="`${fieldId}-seen`" class="give-row-hint">{{ hint }}</p>
    </div>
    <ul v-if="wish.notes.length" class="wish-notes-list" :aria-labelledby="`${fieldId}-title`">
      <li v-for="note in wish.notes" :key="changes.keyOf(note.id)" class="note">
        <header>
          <strong>{{ note.mine ? t('purchase.you') : note.author ?? t('purchase.someone') }}</strong>
          <span class="note-when">
            <NuxtTime :datetime="note.createdAt" :locale="locale" date-style="medium" time-style="short" />
            <span v-if="note.edited">({{ t('notes.edited') }})</span>
          </span>
          <button
            v-if="note.mine && !edits.isOpen(note.id)"
            type="button"
            class="icon-button"
            :data-edits="changes.keyOf(note.id)"
            :aria-label="t('notes.edit')"
            :title="t('notes.edit')"
            @click="edits.start(note.id)"
          >
            <AppIcon name="pencil" />
          </button>
          <button
            v-if="note.mine"
            type="button"
            class="icon-button"
            :aria-label="t('notes.delete')"
            :title="t('notes.delete')"
            @click="remove(note.id, $event.currentTarget as HTMLElement)"
          >
            <AppIcon name="close" />
          </button>
        </header>
        <CommentEdit
          v-if="note.mine && edits.isOpen(note.id)"
          :data-edit="changes.keyOf(note.id)"
          :value="note.body"
          :label="t('notes.editLabel')"
          :save-label="t('notes.save')"
          :cancel-label="t('notes.cancel')"
          :save="(text, saved) => edits.save(note.id, text, saved)"
          :failure="edits.failureOf(note.id)"
          @done="edits.done(note.id, $event)"
        />
        <p v-else>{{ note.body }}</p>
      </li>
    </ul>

    <div v-if="!writing" class="wish-notes-write">
      <artui-button>
        <button ref="writeButton" data-variant="secondary" data-size="s" type="button" :aria-describedby="hint ? `${fieldId}-seen` : undefined" @click="write"><AppIcon name="message" />{{ t('notes.write') }}</button>
      </artui-button>
      <p v-if="!wish.notes.length" class="give-row-hint" aria-hidden="true">{{ emptyHint }}</p>
    </div>
    <form v-else ref="form" class="form" method="post" novalidate @submit.prevent="run">
      <p v-if="message" class="form-message" role="alert">{{ message }}</p>
      <FormField :id="fieldId" v-slot="field" :label="t('notes.editLabel')" :error="errors.body">
        <textarea
          :id="fieldId"
          v-model="body"
          name="body"
          rows="2"
          maxlength="1000"
          required
          :aria-describedby="field.describedBy"
          :aria-invalid="field.invalid"
        />
      </FormField>
      <div class="actions">
        <artui-button>
          <button data-size="s" type="submit" :aria-disabled="pending || undefined">{{ t('notes.add') }}</button>
        </artui-button>
        <artui-button>
          <button data-size="s" data-variant="quiet" type="button" @click="cancel">{{ t('notes.cancel') }}</button>
        </artui-button>
      </div>
    </form>
    <ConfirmDialog ref="confirm" :title="t('notes.deleteTitle')" :body="t('notes.deleteBody')" :confirm="t('notes.delete')" />
  </div>
</template>

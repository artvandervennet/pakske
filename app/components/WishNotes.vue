<script setup lang="ts">
import type { BuyerWish } from '#shared/schemas/list'

// The notes buyers leave each other on a wish. The server only sends them to buyers, and only
// a buyer of this wish gets this component. `hiddenFrom` is everyone who never sees them: the
// list's owners and the wish's other owners. The field's label says so ("Art ziet dit niet"),
// between its name and the field (FormField), so it is read before anything is typed.
const props = defineProps<{ wish: BuyerWish, token: string, hiddenFrom: string[] }>()
defineEmits<{ changed: [] }>()

const { t, locale } = useI18n()
const names = useNames()
const { parse } = useApiError()
const body = ref('')
// Several rows can be open at once, each with its own form.
const fieldId = computed(() => `note-${props.wish.id}`)
// A list whose owners' accounts are gone has nobody to hide the notes from.
const hint = computed(() => props.hiddenFrom.length
  ? t('notes.hint', { names: names(props.hiddenFrom) }, props.hiddenFrom.length)
  : undefined)

// A note shows under the others at the press and the field empties for the next one; the notes
// on one wish go out in the order they were written (useListChanges). A refusal takes the note
// away and puts what was written back in the field, above what is typed there now, with the
// reason above it. An empty field still asks the server, which says what is missing.
// The refused text is kept by the list's changes, not here: the card may be folded by the time
// the refusal comes. The field takes it back when the card opens, and gives back what it still
// holds of it when the card folds before it was posted again (useRefusedDraft).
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
    body.value = aboveTyped(refused.map(one => one.text), body.value)
  },
  held: () => (refusal.value && body.value.trim() ? [{ text: body.value, ...refusal.value, about: props.wish.title }] : []),
})

// A note of your own goes at the press, with the button that was pressed: the focus goes to the
// card's fold button, where it ended up once the list had it gone. A refusal brings the note
// back and says why above the field. The list is fetched again either way (useListChanges).
const root = useTemplateRef<HTMLElement>('root')
async function remove(id: string) {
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
    <h4 v-if="wish.notes.length" :id="`${fieldId}-title`" class="wish-label">{{ t('notes.title') }}</h4>
    <ul v-if="wish.notes.length" class="wish-notes-list" :aria-labelledby="`${fieldId}-title`">
      <li v-for="note in wish.notes" :key="changes.keyOf(note.id)" class="note">
        <header>
          <!-- No author: the account that wrote it is deleted. -->
          <strong>{{ note.mine ? t('purchase.you') : note.author ?? t('purchase.someone') }}</strong>
          <NuxtTime :datetime="note.createdAt" :locale="locale" date-style="medium" time-style="short" />
          <button
            v-if="note.mine"
            type="button"
            class="icon-button"
            :aria-label="t('notes.delete')"
            :title="t('notes.delete')"
            @click="remove(note.id)"
          >
            <AppIcon name="close" />
          </button>
        </header>
        <p>{{ note.body }}</p>
      </li>
    </ul>

    <form ref="form" class="form" method="post" novalidate @submit.prevent="run">
      <p v-if="message" class="form-message" role="alert">{{ message }}</p>
      <FormField :id="fieldId" v-slot="field" :label="t('notes.label')" :hint="hint" :error="errors.body">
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
        <art-button size="s">
          <button type="submit" :aria-disabled="pending || undefined">{{ t('notes.add') }}</button>
        </art-button>
      </div>
    </form>
  </div>
</template>

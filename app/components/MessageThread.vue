<script setup lang="ts">
import type { ListThread, ThreadMessage } from '#shared/schemas/list'

// One conversation with a list's owners: what was written, and the field for the next message.
// For someone who doesn't own the list it is their own conversation, or only the field before
// they wrote anything. For an owner it is one of the list's conversations, to answer in. The
// server never sends who an owner's conversation is with, so the other side reads "Iemand".
const props = defineProps<{
  token: string
  thread?: ListThread
  owns: boolean
  /** The list's owners, for the line that says who reads a message. */
  owners: string[]
  /** An owner's conversations are told apart by a number. */
  label?: string
}>()
const emit = defineEmits<{ changed: [], remove: [from: HTMLElement], removeLast: [messageId: string] }>()

const { t, locale } = useI18n()
const names = useNames()
const { parse } = useApiError()

const body = ref('')
const sent = ref('')
// Several conversations can be on the page, each with its own field.
const fieldId = computed(() => `message-${props.thread?.id ?? 'new'}`)
const hint = computed(() => props.owns
  ? t('messages.answerHint')
  : t('messages.hint', { names: names(props.owners) }, props.owners.length))

const who = (message: ThreadMessage) => message.mine
  ? t('purchase.you')
  // An owner whose account is gone has no name left; the other side never had one here.
  : message.fromOwner ? message.owner ?? t('purchase.someone') : t('messages.someone')

// A message shows at the end of the conversation at the press, "Verzonden" is said and the field
// empties (useListChanges). Someone's first message starts their conversation on the page; the
// server makes it and gives it its id, which nothing here makes up or sends. A refusal takes the
// message away and puts it back in the field, above what is typed there now, with the reason
// above it. An empty field still asks the server, which says what is missing.
const changes = injectListChanges()
const { form, pending, message: failure, errors, run } = useForm(async () => {
  sent.value = ''
  const text = body.value
  const thread = props.owns ? props.thread?.id : undefined
  if (!text.trim()) {
    await $fetch(`/api/lists/${props.token}/messages`, { method: 'POST', body: { body: text, thread } })
    return
  }
  body.value = ''
  const done = t('messages.sent')
  sent.value = done
  void changes.sendMessage(text, thread).then((refusal) => {
    if (refusal === null) return
    if (sent.value === done) sent.value = ''
    const parsed = parse(refusal)
    failure.value = parsed.fields.body ? '' : parsed.message
    errors.value = parsed.fields.body ? { body: parsed.fields.body } : {}
    body.value = body.value.trim() ? `${text}\n${body.value}` : text
  })
})

// A message goes at the press (useListChanges), and the focus goes to the field below, which is
// always there. A refusal brings it back where it was, with the reason above the field.
async function remove(id: string) {
  // An owner's conversation goes with its last message, and this part of the page with it: the
  // band around it says what happened and why, as for deleting the whole conversation.
  if (props.owns && props.thread?.messages.length === 1) return emit('removeLast', id)
  failure.value = ''
  sent.value = ''
  const done = changes.removeMessage(id)
  await nextTick()
  if (!document.activeElement || document.activeElement === document.body) document.getElementById(fieldId.value)?.focus()
  const refusal = await done
  if (refusal !== null) failure.value = parse(refusal).message
}
</script>

<template>
  <div class="thread" :role="label ? 'group' : undefined" :aria-label="label">
    <ol v-if="thread" class="thread-messages">
      <li v-for="message in thread.messages" :key="changes.keyOf(message.id)" class="note" :class="{ mine: message.mine }">
        <header>
          <strong>{{ who(message) }}</strong>
          <NuxtTime :datetime="message.createdAt" :locale="locale" date-style="medium" time-style="short" />
          <button
            v-if="message.mine"
            type="button"
            class="icon-button"
            :aria-label="t('messages.delete')"
            :title="t('messages.delete')"
            @click="remove(message.id)"
          >
            <AppIcon name="close" />
          </button>
        </header>
        <p>{{ message.body }}</p>
      </li>
    </ol>

    <form ref="form" class="form" method="post" novalidate @submit.prevent="run">
      <p v-if="failure" class="form-message" role="alert">{{ failure }}</p>
      <FormField :id="fieldId" v-slot="field" :label="owns ? t('messages.answerLabel') : t('messages.label')" :hint="hint" :error="errors.body">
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
          <button type="submit" :aria-disabled="pending || undefined">{{ owns ? t('messages.answer') : t('messages.send') }}</button>
        </art-button>
        <art-button v-if="owns" variant="quiet" size="s">
          <button type="button" @click="emit('remove', $event.currentTarget as HTMLElement)">{{ t('messages.deleteThread') }}</button>
        </art-button>
        <!-- Always there, so the word is announced when it appears. -->
        <p class="thread-sent" role="status">{{ sent }}</p>
      </div>
    </form>
  </div>
</template>

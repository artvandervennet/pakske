<script setup lang="ts">
import type { ListThread, ThreadMessage } from '#shared/schemas/list'

const props = defineProps<{
  token: string
  thread?: ListThread
  owns: boolean
  owners: string[]
  label?: string
}>()
const emit = defineEmits<{ changed: [], remove: [from: HTMLElement], removeLast: [messageId: string] }>()

const { t, locale } = useI18n()
const names = useNames()
const { parse } = useApiError()

const body = ref('')
const sent = ref('')
const fieldId = computed(() => `message-${props.thread?.id ?? 'new'}`)
const hint = computed(() => props.owns
  ? t('messages.answerHint')
  : t('messages.hint', { names: names(props.owners) }, props.owners.length))

const who = (message: ThreadMessage) => message.mine
  ? t('purchase.you')
  : message.fromOwner ? message.owner ?? t('purchase.someone') : t('messages.someone')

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

const root = useTemplateRef<HTMLElement>('root')
const edits = useCommentEdit(() => root.value, (id, text) => changes.editMessage(id, text))

const confirm = useTemplateRef('confirm')
async function remove(id: string, from: HTMLElement) {
  if (!await confirm.value?.ask(from)) return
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
  <div ref="root" class="thread" :role="label ? 'group' : undefined" :aria-label="label">
    <ol v-if="thread" class="thread-messages">
      <li v-for="message in thread.messages" :key="changes.keyOf(message.id)" class="note" :class="{ mine: message.mine }">
        <header>
          <strong>{{ who(message) }}</strong>
          <span class="note-when">
            <NuxtTime :datetime="message.createdAt" :locale="locale" date-style="medium" time-style="short" />
            <span v-if="message.edited">({{ t('messages.edited') }})</span>
          </span>
          <button
            v-if="message.mine && !edits.isOpen(message.id)"
            type="button"
            class="icon-button"
            :data-edits="changes.keyOf(message.id)"
            :aria-label="t('messages.edit')"
            :title="t('messages.edit')"
            @click="edits.start(message.id)"
          >
            <AppIcon name="pencil" />
          </button>
          <button
            v-if="message.mine"
            type="button"
            class="icon-button"
            :aria-label="t('messages.delete')"
            :title="t('messages.delete')"
            @click="remove(message.id, $event.currentTarget as HTMLElement)"
          >
            <AppIcon name="close" />
          </button>
        </header>
        <CommentEdit
          v-if="message.mine && edits.isOpen(message.id)"
          :data-edit="changes.keyOf(message.id)"
          :value="message.body"
          :label="t('messages.editLabel')"
          :save-label="t('messages.save')"
          :cancel-label="t('messages.cancel')"
          :save="(text, saved) => edits.save(message.id, text, saved)"
          :failure="edits.failureOf(message.id)"
          @done="edits.done(message.id, $event)"
        />
        <p v-else>{{ message.body }}</p>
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
        <artui-button>
          <button data-size="s" type="submit" :aria-disabled="pending || undefined">{{ owns ? t('messages.answer') : t('messages.send') }}</button>
        </artui-button>
        <artui-button v-if="owns">
          <button data-variant="quiet" data-size="s" type="button" @click="emit('remove', $event.currentTarget as HTMLElement)">{{ t('messages.deleteThread') }}</button>
        </artui-button>
        <p class="thread-sent" role="status">{{ sent }}</p>
      </div>
    </form>
    <ConfirmDialog ref="confirm" :title="t('messages.deleteTitle')" :body="t('messages.deleteBody')" :confirm="t('messages.delete')" />
  </div>
</template>

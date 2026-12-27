<script setup lang="ts">
import type { ListThread } from '#shared/schemas/list'

const props = defineProps<{ token: string, threads: ListThread[], owners: string[], owns: boolean }>()
const emit = defineEmits<{ changed: [] }>()

const { t } = useI18n()
const names = useNames()
const { parse } = useApiError()
const { loggedIn } = useUserSession()
const route = useRoute()
const localePath = useLocalePath()

const loginLink = computed(() => ({ path: localePath('/login'), query: { next: `${route.path}#messages` } }))

// Safari doesn't focus a button that is clicked, so the dialog has nothing to give the focus
// back to by itself after "Annuleren".
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const heading = useTemplateRef<HTMLElement>('heading')
const leaving = ref<string | null>(null)
let asker: HTMLElement | null = null
const status = ref('')
const error = ref('')
const changes = injectListChanges()

function askToDelete(threadId: string, from: HTMLElement) {
  leaving.value = threadId
  asker = from
  dialog.value?.showModal()
}

async function onDialogClose() {
  const threadId = leaving.value
  const choice = dialog.value?.returnValue ?? ''
  if (dialog.value) dialog.value.returnValue = ''
  if (choice !== 'delete' || !threadId) return void asker?.focus()
  await goes(changes.removeThread(threadId))
}

const removeLast = (messageId: string) => goes(changes.removeMessage(messageId))

async function goes(answer: Promise<unknown>) {
  const done = t('messages.threadDeleted')
  status.value = done
  error.value = ''
  await nextTick()
  heading.value?.focus()
  const failure = await answer
  if (failure === null) return
  if (status.value === done) status.value = ''
  error.value = parse(failure).message
}
</script>

<template>
  <section id="messages" class="band section" data-paint="2" aria-labelledby="messages-title">
    <div class="inner">
      <div class="section-head">
        <h2 id="messages-title" ref="heading" class="section-title" tabindex="-1">
          {{ owns ? t('messages.title') : t('messages.titleTo', { names: names(owners) }) }}
        </h2>
      </div>
      <div class="section-body">
        <template v-if="owns">
          <p class="muted thread-lead">{{ t('messages.ownerLead') }}</p>
          <p class="form-message" role="status">{{ status }}</p>
          <p v-if="error" class="form-message" role="alert">{{ error }}</p>
          <ul class="threads">
            <li v-for="(thread, index) in threads" :key="thread.id">
              <MessageThread
                :token="token"
                :thread="thread"
                :owners="owners"
                :label="t('messages.thread', { n: threads.length - index })"
                owns
                @changed="emit('changed')"
                @remove="from => askToDelete(thread.id, from)"
                @remove-last="removeLast"
              />
            </li>
          </ul>
        </template>
        <MessageThread v-else-if="loggedIn" :token="token" :thread="threads[0]" :owners="owners" :owns="false" @changed="emit('changed')" />
        <p v-else class="muted">
          {{ t('messages.loginHint', { names: names(owners) }) }}
          <NuxtLink :to="loginLink">{{ t('nav.login') }}</NuxtLink>
        </p>
      </div>
    </div>

    <dialog v-if="owns" ref="dialog" class="dialog" aria-labelledby="thread-delete-title" aria-describedby="thread-delete-text" @close="onDialogClose">
      <h2 id="thread-delete-title">{{ t('messages.deleteThreadTitle') }}</h2>
      <p id="thread-delete-text">{{ t('messages.deleteThreadBody') }}</p>
      <form method="dialog" class="actions">
        <artui-button>
          <button data-variant="secondary" type="submit" value="cancel" autofocus>{{ t('list.deleteCancel') }}</button>
        </artui-button>
        <artui-button class="danger">
          <button type="submit" value="delete">{{ t('messages.deleteThread') }}</button>
        </artui-button>
      </form>
      <DialogClose />
    </dialog>
  </section>
</template>

<script setup lang="ts">
import type { FriendView } from '#shared/schemas/friends'

const props = defineProps<{ friend: FriendView, waiting?: boolean }>()
const emit = defineEmits<{ remove: [friend: FriendView] }>()

const { t } = useI18n()
const localePath = useLocalePath()
const { parse } = useApiError()
const id = useId()
const changes = injectPageChanges()

const details = useTemplateRef<HTMLDetailsElement>('details')
const summary = useTemplateRef<HTMLElement>('summary')

function show() {
  if (details.value) details.value.open = true
  summary.value?.focus()
}
defineExpose({ show })

const listsKey = computed(() => `friend:${props.friend.id}:lists`)
const served = computed(() => props.friend.shows.filter(list => list.shown).map(list => list.token).sort())
const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((token, at) => token === b[at])
const ticked = computed(() => new Set(changes.shown(listsKey.value, served.value)))
const saved = ref(false)
const error = ref('')
let savedTimer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(savedTimer))

async function flip(token: string, on: boolean) {
  const next = new Set(ticked.value)
  if (on) next.add(token)
  else next.delete(token)
  saved.value = false
  error.value = ''
  const friendId = props.friend.id
  const failure = await changes.change(listsKey.value, [...next].sort(),
    lists => $fetch<unknown>(`/api/friends/${friendId}/lists`, { method: 'PUT', body: { lists } }), sameSet)
  if (failure !== null) {
    error.value = parse(failure).message
    return
  }
  saved.value = true
  clearTimeout(savedTimer)
  savedTimer = setTimeout(() => (saved.value = false), 3000)
}

const shown = computed(() => ticked.value.size)
const counts = computed(() => `${t('friends.showsCount', { n: shown.value }, shown.value)} · ${t('friends.seesCount', { n: props.friend.sees.length }, props.friend.sees.length)}`)

const removeDialog = useTemplateRef<HTMLDialogElement>('removeDialog')

function onRemoveClose() {
  const dialog = removeDialog.value
  // Escape sets no answer, and browsers differ on whether it clears the last one: reset it.
  const choice = dialog?.returnValue ?? ''
  if (dialog) dialog.returnValue = ''
  if (choice !== 'remove') return
  error.value = ''
  emit('remove', props.friend)
}
</script>

<template>
  <li :id="`friend-${friend.id}`" class="friend-item">
    <details ref="details" class="friend">
      <summary ref="summary">
        <PersonPicture :person="friend" />
        <span class="friend-text">
          <span class="friend-name">{{ friend.name }}</span>
          <span class="row-meta">{{ waiting ? '' : counts }}</span>
        </span>
        <AppIcon name="chevron" />
      </summary>
      <div class="friend-body">
        <fieldset class="friend-shows">
          <legend class="wish-label">{{ t('friends.showsTitle', { name: friend.name }) }}</legend>
          <p v-if="!friend.shows.length && !waiting" class="muted">{{ t('friends.showsNone') }}</p>
          <label v-for="list in friend.shows" :key="list.token" class="switch">
            <input
              type="checkbox"
              :checked="ticked.has(list.token)"
              @change="event => flip(list.token, (event.target as HTMLInputElement).checked)"
            >
            {{ list.title }}
          </label>
        </fieldset>

        <div class="friend-sees">
          <h3 :id="`${id}-sees`" class="wish-label">{{ t('friends.seesTitle', { name: friend.name }) }}</h3>
          <ul v-if="friend.sees.length" class="friend-lists" :aria-labelledby="`${id}-sees`">
            <li v-for="list in friend.sees" :key="list.token">
              <NuxtLink :to="localePath(`/l/${list.token}`)">{{ list.title }}</NuxtLink>
            </li>
          </ul>
          <p v-else-if="!waiting" class="muted">{{ t('friends.seesNone', { name: friend.name }) }}</p>
        </div>

        <div class="friend-foot">
          <p v-if="error" class="form-message" role="alert">{{ error }}</p>
          <p class="visually-hidden" role="status">{{ saved ? t('friends.saved') : '' }}</p>
          <button v-if="!waiting" type="button" class="word-button danger" @click="removeDialog?.showModal()">{{ t('friends.remove') }}</button>
        </div>
      </div>
    </details>

    <dialog ref="removeDialog" class="dialog" :aria-labelledby="`${id}-remove-title`" :aria-describedby="`${id}-remove-text`" @close="onRemoveClose">
      <h2 :id="`${id}-remove-title`">{{ t('friends.removeTitle', { name: friend.name }) }}</h2>
      <p :id="`${id}-remove-text`">{{ t('friends.removeBody', { name: friend.name }) }}</p>
      <form method="dialog" class="actions">
        <artui-button>
          <button data-variant="secondary" type="submit" value="cancel" autofocus>{{ t('friends.cancel') }}</button>
        </artui-button>
        <artui-button class="danger">
          <button type="submit" value="remove">{{ t('friends.removeConfirm') }}</button>
        </artui-button>
      </form>
      <DialogClose />
    </dialog>
  </li>
</template>

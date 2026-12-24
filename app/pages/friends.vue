<script setup lang="ts">
import type { FriendsView, FriendView, RequestsView } from '#shared/schemas/friends'

definePageMeta({ middleware: 'auth' })

const { t } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const { parse } = useApiError()

useHead({ title: () => t('friends.title') })

const { data, error, refresh } = await useFetch<FriendsView>('/api/friends')
const changes = useChanges(refresh)
providePageChanges(changes)
const accepted = reactive(new Set<string>())
const newFriends = computed((): FriendView[] => (data.value?.requests.incoming ?? [])
  .filter(request => accepted.has(request.id) && changes.gone(`request:${request.id}`))
  .filter(request => !data.value?.friends.some(friend => friend.id === request.fromId))
  .map(request => ({ id: request.fromId, name: request.from, picture: null, shows: [], sees: [] })))
const waitingFor = computed(() => new Set(newFriends.value.map(friend => friend.id)))
const byName = (a: FriendView, b: FriendView) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.id - b.id)
const friends = computed(() => [...(data.value?.friends ?? []).filter(friend => !changes.gone(`friend:${friend.id}`)), ...newFriends.value].sort(byName))
const incoming = computed(() => (data.value?.requests.incoming ?? []).filter(request => !changes.gone(`request:${request.id}`)))
const outgoing = computed(() => (data.value?.requests.outgoing ?? []).filter(request => !changes.gone(`request:${request.id}`)))
const loadError = computed(() => (error.value ? parse(error.value).message : ''))

const { markRequestsSeen } = useNotices()

const rows = new Map<number, { show: () => void }>()
function rowRef(id: number, row: unknown) {
  if (row) rows.set(id, row as { show: () => void })
  else rows.delete(id)
}
async function showFriend(id: number) {
  await nextTick()
  rows.get(id)?.show()
}
const nuxtApp = useNuxtApp()
onMounted(() => {
  markRequestsSeen(data.value?.requests.incoming ?? []).catch(() => {})
  const named = /^#friend-(\d+)$/.exec(route.hash)
  if (!named) return
  const open = () => showFriend(Number(named[1]))
  open()
  const off = nuxtApp.hook('page:finish', () => {
    off()
    open()
  })
  onBeforeUnmount(off)
})

const link = ref<string | null>(null)
const linkSheet = useTemplateRef<{ open: (from?: HTMLElement | null) => void }>('linkSheet')
const making = ref(false)
const linkError = ref('')

async function addFriend(event: Event) {
  if (making.value) return
  making.value = true
  link.value = null
  linkError.value = ''
  linkSheet.value?.open(event.currentTarget as HTMLElement)
  try {
    const made = await $fetch<{ token: string }>('/api/friends/links', { method: 'POST' })
    link.value = localePath(`/f/${made.token}`)
  }
  catch (failure) {
    linkError.value = parse(failure).message
  }
  finally {
    making.value = false
  }
}

const friendsTitle = useTemplateRef<HTMLElement>('friendsTitle')
const status = ref('')
const actionError = ref('')

async function focusHeading() {
  await nextTick()
  if (!document.activeElement || document.activeElement === document.body) friendsTitle.value?.focus()
}

async function settle(key: string, request: () => Promise<unknown>, done: string) {
  status.value = done
  actionError.value = ''
  const answer = changes.change(key, true, request)
  await focusHeading()
  const failure = await answer
  if (failure === null) return
  if (status.value === done) status.value = ''
  actionError.value = parse(failure).message
}

type Incoming = RequestsView['incoming'][number]
type Outgoing = RequestsView['outgoing'][number]

async function accept(request: Incoming) {
  status.value = ''
  actionError.value = ''
  accepted.add(request.id)
  const answer = changes.change(`request:${request.id}`, true, () => $fetch<unknown>(`/api/friends/requests/${request.id}/accept`, { method: 'POST' }))
  await showFriend(request.fromId)
  const failure = await answer
  if (failure === null) return
  accepted.delete(request.id)
  actionError.value = parse(failure).message
  await focusHeading()
}

const decline = (request: Incoming) =>
  settle(`request:${request.id}`, () => $fetch<unknown>(`/api/friends/requests/${request.id}/decline`, { method: 'POST' }), t('friends.declined', { name: request.from }))

const withdraw = (request: Outgoing) =>
  settle(`request:${request.id}`, () => $fetch<unknown>(`/api/friends/requests/${request.id}`, { method: 'DELETE' }), t('friends.withdrawn'))

const remove = (friend: { id: number, name: string }) =>
  settle(`friend:${friend.id}`, () => $fetch<unknown>(`/api/friends/${friend.id}`, { method: 'DELETE' }), t('friends.removed', { name: friend.name }))
</script>

<template>
  <div>
    <PageHead :title="t('friends.title')" :lead="t('friends.lead')">
      <template #actions>
        <artui-button>
          <button data-variant="secondary" type="button" :aria-disabled="making || undefined" @click="addFriend">{{ t('friends.add') }}</button>
        </artui-button>
      </template>
    </PageHead>

    <section v-if="incoming.length || outgoing.length" class="band section" data-paint="1" aria-labelledby="requests-title">
      <div class="inner">
        <div class="section-head">
          <h2 id="requests-title" class="section-title">{{ t('friends.requests') }}</h2>
        </div>
        <div class="section-body">
          <ul v-if="incoming.length" class="rows friends-requests">
            <li v-for="request in incoming" :key="request.id" class="row notice">
              <p :id="`request-${request.id}`" class="notice-line">
                {{ t('friends.wants', { name: request.from }) }}<template v-if="request.via"> · {{ t('friends.via', { title: request.via }) }}</template>
              </p>
              <div class="notice-actions">
                <artui-button>
                  <button data-size="s" type="button" :aria-describedby="`request-${request.id}`" @click="accept(request)">{{ t('friends.accept') }}</button>
                </artui-button>
                <artui-button>
                  <button data-variant="quiet" data-size="s" type="button" :aria-describedby="`request-${request.id}`" @click="decline(request)">{{ t('friends.decline') }}</button>
                </artui-button>
              </div>
            </li>
          </ul>
          <template v-if="outgoing.length">
            <h3 id="sent-title" class="wish-label friends-sent-title">{{ t('friends.sent') }}</h3>
            <ul class="rows friends-sent" aria-labelledby="sent-title">
              <li v-for="request in outgoing" :key="request.id" class="row">
                <div :id="`sent-${request.id}`" class="row-text">
                  <span class="row-title">{{ request.to }}</span>
                  <span class="row-meta">{{ t('friends.waiting') }}</span>
                </div>
                <artui-button>
                  <button data-variant="quiet" data-size="s" type="button" :aria-describedby="`sent-${request.id}`" @click="withdraw(request)">{{ t('friends.withdraw') }}</button>
                </artui-button>
              </li>
            </ul>
          </template>
        </div>
      </div>
    </section>

    <section class="band section" :data-paint="incoming.length || outgoing.length ? 2 : 1" aria-labelledby="friends-title">
      <div class="inner">
        <div class="section-head">
          <h2 id="friends-title" ref="friendsTitle" class="section-title" tabindex="-1">{{ t('friends.yours') }}</h2>
        </div>
        <div class="section-body">
          <!-- Always there, so the words are announced when they appear. -->
          <p class="form-message" role="status">{{ status }}</p>
          <p v-if="actionError" class="form-message" role="alert">{{ actionError }}</p>
          <p v-if="loadError" class="form-message">{{ loadError }}</p>
          <ul v-if="friends.length" class="rows friends-list">
            <FriendRow v-for="friend in friends" :key="friend.id" :ref="row => rowRef(friend.id, row)" :friend="friend" :waiting="waitingFor.has(friend.id)" @remove="remove" />
          </ul>
          <p v-else-if="!loadError" class="muted friends-none">{{ t('friends.none') }}</p>
        </div>
      </div>
    </section>
    <ShareSheet ref="linkSheet" :title="t('friends.add')" :note="t('friends.linkText')" :path="link" :text="t('friends.linkShareText')" :error="linkError" />
  </div>
</template>

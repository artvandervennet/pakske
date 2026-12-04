<script setup lang="ts">
import type { RequestsView } from '#shared/schemas/friends'
import type { NoticeView } from '#shared/schemas/list'

// What the bell in the header opens: the notices and the friend requests that wait. On a wide
// screen it is a panel that hangs under the bell and leaves the page as it is; on a narrow one
// the same rows come up as a sheet against the bottom edge, like "Delen". They are asked for
// when it opens, and opening counts as having seen them, which takes the bell's dot away.
// It lives beside <art-header>, not in it: what sits in the header's light DOM and isn't a link
// or an action goes into the list that folds away under "Menu".
type FriendRequest = RequestsView['incoming'][number]

const { t } = useI18n()
const localePath = useLocalePath()
const { parse } = useApiError()
const { markSeen } = useNotices()
const route = useRoute()

const sheet = useTemplateRef<HTMLDialogElement>('sheet')
const menu = useTemplateRef<HTMLElement>('menu')
const sheetTitle = useTemplateRef<HTMLElement>('sheetTitle')
const menuTitle = useTemplateRef<HTMLElement>('menuTitle')
// Which of the two is open. The rows are in the one that was opened last (`drawn`), so they
// are in the page once, and stay there while it fades out after closing.
const shown = ref<'menu' | 'sheet' | null>(null)
const drawn = ref<'menu' | 'sheet' | null>(null)
let bell: HTMLElement | null = null

const served = ref<{ notices: NoticeView[], requests: FriendRequest[] }>({ notices: [], requests: [] })
const loaded = ref(false)
// Only accepting waits for its answer, which names the new friend's row it leads to.
const busy = ref<string | null>(null)
const status = ref('')
const error = ref('')
// A row that is wiped, undone or declined goes at the press, and comes back on a refusal.
const changes = useChanges(load)
const notices = computed(() => served.value.notices.filter(notice => !changes.gone(`notice:${notice.id}`)))
const requests = computed(() => served.value.requests.filter(request => !changes.gone(`request:${request.id}`)))
const empty = computed(() => loaded.value && !notices.value.length && !requests.value.length)

// The latest load wins: an older answer that comes after a newer one is dropped. False when no
// rows came of it (it failed, or was overtaken), so the changes don't count it as a list that came
// in (useChanges).
let loads = 0
async function load(): Promise<boolean> {
  const mine = ++loads
  try {
    const answer = await $fetch<{ notices: NoticeView[], requests: FriendRequest[] }>('/api/notices')
    if (mine !== loads) return false
    served.value = answer
    loaded.value = true
    return true
  }
  catch (failure) {
    if (mine === loads) error.value = parse(failure).message
    return false
  }
}

const heading = () => (shown.value === 'sheet' ? sheetTitle.value : menuTitle.value)

/** The bell: opens what fits the screen, or closes it again. */
async function toggle(from: HTMLElement) {
  bell = from
  if (shown.value) return close()
  status.value = ''
  error.value = ''
  if (matchMedia('(max-width: 40rem)').matches) {
    shown.value = drawn.value = 'sheet'
    sheet.value?.showModal()
  }
  else {
    shown.value = drawn.value = 'menu'
    menu.value?.showPopover()
  }
  // The heading rather than the first button: a screen reader starts with what this is.
  await nextTick()
  heading()?.focus()
  // The dot goes at once. The server hears of it after the rows are in hand, so the ones that
  // were new still show as new this once. If that fails the dot comes back; nothing here
  // depends on it.
  const read = changes.reload()
  markSeen(read).catch(() => {})
  await read
}

function close() {
  if (shown.value === 'sheet') sheet.value?.close()
  else if (shown.value === 'menu') menu.value?.hidePopover()
}

/** Closed, however that happened: Escape, a click beside it, the cross, a link that was followed. */
function onClosed() {
  if (!shown.value) return
  shown.value = null
  // Back to the bell, unless the person already moved on to something else on the page.
  if (!document.activeElement || document.activeElement === document.body) bell?.focus()
}
function onMenuToggle(event: Event) {
  if ((event as ToggleEvent).newState === 'closed') onClosed()
}

// A notice that was followed took the person somewhere: the panel doesn't stay over that page.
watch(() => route.fullPath, close)

// Every action takes its row away at the press, and the button that was pressed with it; what
// happened is said, and the request follows. The focus goes to the heading, which is always
// there. A refusal brings the rows back and says why; a notice someone already dealt with
// elsewhere answers 404, and the list then catches up.
async function settle(keys: string[], request: () => Promise<unknown>, done: string) {
  status.value = done
  error.value = ''
  // One request for all of them: the first row asks for it, the others share it.
  let sent: Promise<unknown> | undefined
  const send = () => (sent ??= request())
  const answers = Promise.all(keys.map(key => changes.change(key, true, send)))
  await nextTick()
  if (!document.activeElement || document.activeElement === document.body) heading()?.focus()
  const failure = (await answers).find(answer => answer !== null)
  if (failure === undefined) return
  if (status.value === done) status.value = ''
  error.value = parse(failure).message
}

const undo = (notice: NoticeView) => settle(
  [`notice:${notice.id}`],
  () => $fetch<unknown>(`/api/lists/${notice.token}/wishes/${notice.wishId}/owners/${notice.actorId}/undo`, { method: 'POST' }),
  t('notice.undone'),
)
const dismiss = (notice: NoticeView) => settle([`notice:${notice.id}`], () => $fetch<unknown>(`/api/notices/${notice.id}`, { method: 'DELETE' }), t('notice.dismissed'))
// "Alles wissen" takes away the notices that only say something. A row that still has a choice
// in it stays: a friend request, something a friend sent (closing that one is saying no), and
// a notice that can be undone. It names the notices on screen, so one that arrives meanwhile
// isn't wiped unread.
const clearable = computed(() => notices.value.filter(notice => !notice.invite && !notice.canUndo))
function clearAll() {
  // Read at the press: the rows are gone by the time the request goes out.
  const ids = clearable.value.map(notice => notice.id)
  if (!ids.length) return
  return settle(ids.map(id => `notice:${id}`), () => $fetch<unknown>('/api/notices/dismiss', { method: 'POST', body: { ids } }), t('notice.cleared'))
}
// Declining says so here and tells the sender nothing. Not while an accept is on its way: the
// buttons say so (`aria-disabled`), and a press then does nothing, so the two can't cross.
const decline = (request: FriendRequest) => busy.value ? undefined : settle(
  [`request:${request.id}`],
  () => $fetch<unknown>(`/api/friends/requests/${request.id}/decline`, { method: 'POST' }),
  t('friends.declined', { name: request.from }),
)

/**
 * Accepting goes on to the new friend's row on the friends page, where nothing is switched on
 * yet. It waits for the server: that page loads its friends when it opens, and the new friend is
 * among them only once the server made the two friends.
 */
async function accept(request: FriendRequest) {
  if (busy.value) return
  busy.value = request.id
  error.value = ''
  try {
    const made = await $fetch<{ friendId: number }>(`/api/friends/requests/${request.id}/accept`, { method: 'POST' })
    close()
    await navigateTo({ path: localePath('/friends'), hash: `#friend-${made.friendId}` })
  }
  catch (failure) {
    error.value = parse(failure).message
    await changes.reload()
  }
  finally {
    busy.value = null
  }
}

defineExpose({ toggle, open: computed(() => shown.value !== null) })
</script>

<template>
  <dialog ref="sheet" class="dialog sheet notices-sheet" aria-labelledby="notices-sheet-title" @click="$event.target === sheet && sheet?.close()" @close="onClosed">
    <div v-if="drawn === 'sheet'" class="sheet-body">
      <!-- Words, not a cross: every row under it has a cross of its own, which wipes that row. -->
      <div class="sheet-head">
        <h2 id="notices-sheet-title" ref="sheetTitle" tabindex="-1">{{ t('nav.notices') }}</h2>
        <button v-if="clearable.length" type="button" class="word-button notices-clear" @click="clearAll">{{ t('notice.clearAll') }}</button>
        <button type="button" class="word-button" @click="sheet?.close()">{{ t('share.close') }}</button>
      </div>
      <p v-if="error" class="form-message" role="alert">{{ error }}</p>
      <NoticeList :notices="notices" :requests="requests" :busy="busy" @accept="accept" @decline="decline" @undo="undo" @dismiss="dismiss" />
      <p v-if="empty" class="notice-none">{{ t('notice.none') }}</p>
      <p class="visually-hidden" role="status">{{ status }}</p>
    </div>
  </dialog>
  <div id="notices-menu" ref="menu" class="menu anchored end notices-menu" popover role="dialog" aria-labelledby="notices-menu-title" style="position-anchor: --bell" @toggle="onMenuToggle">
    <template v-if="drawn === 'menu'">
      <div class="notices-head">
        <h2 id="notices-menu-title" ref="menuTitle" class="notices-title" tabindex="-1">{{ t('nav.notices') }}</h2>
        <button v-if="clearable.length" type="button" class="word-button notices-clear" @click="clearAll">{{ t('notice.clearAll') }}</button>
      </div>
      <p v-if="error" class="form-message" role="alert">{{ error }}</p>
      <NoticeList :notices="notices" :requests="requests" :busy="busy" @accept="accept" @decline="decline" @undo="undo" @dismiss="dismiss" />
      <p v-if="empty" class="notice-none">{{ t('notice.none') }}</p>
      <p class="visually-hidden" role="status">{{ status }}</p>
    </template>
  </div>
</template>

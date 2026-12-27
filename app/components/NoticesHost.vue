<script setup lang="ts">
import type { RequestsView } from '#shared/schemas/friends'
import type { NoticeView } from '#shared/schemas/list'

type FriendRequest = RequestsView['incoming'][number]

const { t } = useI18n()
const localePath = useLocalePath()
const { parse } = useApiError()
const { markSeen } = useNotices()
const route = useRoute()
const removal = useUndo()

const sheet = useTemplateRef<HTMLDialogElement>('sheet')
const menu = useTemplateRef<HTMLElement>('menu')
const sheetTitle = useTemplateRef<HTMLElement>('sheetTitle')
const menuTitle = useTemplateRef<HTMLElement>('menuTitle')
const shown = ref<'menu' | 'sheet' | null>(null)
const drawn = ref<'menu' | 'sheet' | null>(null)
let bell: HTMLElement | null = null

const served = ref<{ notices: NoticeView[], requests: FriendRequest[] }>({ notices: [], requests: [] })
const loaded = ref(false)
const busy = ref<string | null>(null)
const status = ref('')
const error = ref('')
const changes = useChanges(load)
const notices = computed(() => served.value.notices.filter(notice => !changes.gone(`notice:${notice.id}`)))
const requests = computed(() => served.value.requests.filter(request => !changes.gone(`request:${request.id}`)))
const empty = computed(() => loaded.value && !notices.value.length && !requests.value.length)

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
  await nextTick()
  heading()?.focus()
  const read = changes.reload()
  markSeen(read).catch(() => {})
  await read
}

function close() {
  if (shown.value === 'sheet') sheet.value?.close()
  else if (shown.value === 'menu') menu.value?.hidePopover()
}

function onClosed() {
  if (!shown.value) return
  shown.value = null
  if (!document.activeElement || document.activeElement === document.body) bell?.focus()
}
function onMenuToggle(event: Event) {
  if ((event as ToggleEvent).newState === 'closed') onClosed()
}

watch(() => route.fullPath, close)

async function settle(keys: string[], request: () => Promise<unknown>, done: string, undoable = true) {
  status.value = undoable ? '' : done
  error.value = ''
  let sent: Promise<unknown> | undefined
  const send = () => (sent ??= undoable ? removal.hold(done, request) : request())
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
  false,
)
const dismiss = (notice: NoticeView) => settle([`notice:${notice.id}`], () => $fetch<unknown>(`/api/notices/${notice.id}`, { method: 'DELETE', keepalive: true }), t('notice.dismissed'))
const clearable = computed(() => notices.value.filter(notice => !notice.invite && !notice.canUndo))
function clearAll() {
  // Read at the press: the rows are gone by the time the request goes out.
  const ids = clearable.value.map(notice => notice.id)
  if (!ids.length) return
  return settle(ids.map(id => `notice:${id}`), () => $fetch<unknown>('/api/notices/dismiss', { method: 'POST', body: { ids }, keepalive: true }), t('notice.cleared'))
}
const decline = (request: FriendRequest) => busy.value ? undefined : settle(
  [`request:${request.id}`],
  () => $fetch<unknown>(`/api/friends/requests/${request.id}/decline`, { method: 'POST', keepalive: true }),
  t('friends.declined', { name: request.from }),
)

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

watch(shown, on => (removal.inPanel.value = on !== null))
onBeforeUnmount(() => (removal.inPanel.value = false))

defineExpose({ toggle, open: computed(() => shown.value !== null) })
</script>

<template>
  <dialog ref="sheet" class="dialog sheet notices-sheet" aria-labelledby="notices-sheet-title" @click="$event.target === sheet && sheet?.close()" @close="onClosed">
    <div v-if="drawn === 'sheet'" class="sheet-body">
      <div class="sheet-head">
        <h2 id="notices-sheet-title" ref="sheetTitle" tabindex="-1">{{ t('nav.notices') }}</h2>
        <button v-if="clearable.length" type="button" class="word-button notices-clear" @click="clearAll">{{ t('notice.clearAll') }}</button>
        <button type="button" class="word-button" @click="sheet?.close()">{{ t('share.close') }}</button>
      </div>
      <p v-if="error" class="form-message" role="alert">{{ error }}</p>
      <NoticeList :notices="notices" :requests="requests" :busy="busy" @accept="accept" @decline="decline" @undo="undo" @dismiss="dismiss" />
      <p v-if="empty" class="notice-none">{{ t('notice.none') }}</p>
      <p class="visually-hidden" role="status">{{ status }}</p>
      <UndoToaster v-if="shown" in-panel />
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
      <UndoToaster v-if="shown" in-panel />
    </template>
  </div>
</template>

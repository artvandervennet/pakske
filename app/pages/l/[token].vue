<script setup lang="ts">
import type { SharePurpose } from '~/components/ShareWishesDialog.vue'
import type { ListSection, WishView } from '#shared/schemas/list'
import type { ListSequence, Step } from '#shared/utils/list-layout'
import type { Refused } from '#shared/utils/refused-drafts'
import type { RowControl } from '~/composables/useListEdit'
import type { ViewPicture } from '~/composables/usePictureViewer'
import type { AskTickWarning } from '~/composables/useTickWarning'

const route = useRoute()
const router = useRouter()
const { t, locale } = useI18n()
const localePath = useLocalePath()
const { parse } = useApiError()

const token = computed(() => String(route.params.token))
const { list: served, servedAt, gone, refresh, movedTo } = await useListView(token)
const changes = useListChanges({ served, servedAt, token: () => token.value, refresh, inOrder: work => edit.queue(work), orderSaved: () => edit.orderSaved() })
provideListChanges(changes)
const list = changes.list
if (movedTo.value) await navigateTo(localePath(`/l/${movedTo.value}`), { replace: true })
watch(movedTo, to => to && navigateTo(localePath(`/l/${to}`), { replace: true }))

useHead({
  title: () => list.value.title,
  link: () => list.value.deleted || list.value.old
    ? []
    : [{ rel: 'alternate', type: 'application/rss+xml', title: list.value.title, href: `${localePath(`/l/${list.value.token}`)}/feed.xml` }],
})

const names = useNames()
const owners = computed(() => names(list.value.owners))
const wishes = computed(() => removedLast(list.value.wishes))

const currency = useCurrency()
const rates = await usePageRates(() => [...list.value.wishes, ...(list.value.ideas ?? [])])

// What the slider covers. It starts with the amounts of the address, which can be any.
const askedBudget = readBudget(route.query.budget, currency.value)
const dearest = computed(() => dearestOf(list.value.wishes, currency.value, rates.value))
const canBudget = computed(() => !list.value.viewerOwnsList && !list.value.old && !list.value.deleted && !gone.value && dearest.value !== null)
const stops = computed(() => budgetStops(dearest.value ?? 0, currency.value, [askedBudget.from, askedBudget.to]))
const range = ref<BudgetRange>(askedBudget)
const budget = computed<Budget | null>(() => {
  const top = stops.value.at(-1)!
  const from = range.value.from === null ? null : Math.min(range.value.from, top)
  const to = range.value.to === null || range.value.to >= top ? null : range.value.to
  return canBudget.value && (from !== null || to !== null) ? { from, to, currency: currency.value } : null
})
const budgetOpen = ref(askedBudget.from !== null || askedBudget.to !== null)
const budgetButton = useTemplateRef<HTMLButtonElement>('budgetButton')
const budgetSlider = useTemplateRef<{ focus: (visible: boolean) => void }>('budgetSlider')
async function openBudget() {
  const byKeyboard = keyboardFocus()
  budgetOpen.value = true
  await nextTick()
  budgetSlider.value?.focus(byKeyboard)
}
async function closeBudget() {
  const byKeyboard = keyboardFocus()
  range.value = { from: null, to: null }
  budgetOpen.value = false
  await nextTick()
  handFocus(budgetButton.value, byKeyboard)
}
// After the thumb rests: Safari refuses an address that changes a hundred times in half a minute.
// One that names a wish (`#wish-12`) is written past the router, which scrolls to that wish at
// every change, and the slider would leave the screen.
let resting: ReturnType<typeof setTimeout> | undefined
const budgetSaid = ref('')
watch(range, (now) => {
  clearTimeout(resting)
  resting = setTimeout(() => {
    budgetSaid.value = budgetStatus.value
    const to = router.resolve({ query: { ...route.query, budget: writeBudget(now, currency.value) }, hash: location.hash })
    if (location.hash) history.replaceState(history.state, '', to.href)
    else router.replace(to)
  }, 300)
})
onBeforeUnmount(() => clearTimeout(resting))
usePreview(() => {
  const { title, owners: whose } = list.value
  const n = list.value.wishes.filter(wish => !(wish.role === 'buyer' && wish.removed)).length
  return {
    title: whose.length && !namesAll(title, whose) ? t('preview.list', { title, names: owners.value }) : title,
    description: t('preview.listLead', { n }, n),
  }
})
const canManage = computed(() => list.value.viewerOwnsList && !list.value.deleted)
const threads = computed(() => list.value.threads ?? [])
const ideas = computed(() => (gone.value ? undefined : list.value.ideas))
const showMessages = computed(() => !list.value.old && !list.value.deleted && !gone.value
  && list.value.owners.length > 0 && (!list.value.viewerOwnsList || threads.value.length > 0 || (served.value.threads?.length ?? 0) > 0))
watch(showMessages, async (on) => {
  if (on) return
  await nextTick()
  if (!document.activeElement || document.activeElement === document.body) wishesTitle.value?.focus()
})
const drew = computed(() => names(list.value.drewOwners ?? []))
const { secretList } = useBuyAnonymously()
watchEffect(() => (secretList.value = drew.value !== ''))
const shareText = computed(() => {
  const whose = list.value.viewerOwnsList ? (list.value.owners.length > 1 ? 'Joint' : 'Own') : list.value.owners.length ? 'Other' : 'Nobody'
  return t(`share.text${whose}`, { title: list.value.title, names: names(list.value.owners) })
})

const open = reactive(new Set<number>())
async function toggle(id: number) {
  if (open.has(id)) open.delete(id)
  else open.add(id)
  if (rowMessage.value?.wishId === id) rowMessage.value = null
  if (budget.value === null || open.has(id)) return
  await nextTick()
  if (!document.getElementById(`wish-${id}`) && (!document.activeElement || document.activeElement === document.body)) wishesTitle.value?.focus()
}

// A link to one wish (`/l/<token>#wish-12`, also where logging in returns to) opens that row,
// and the group it is in. The server never sees the part after #, so this waits for the browser.
onMounted(async () => {
  const id = Number(/^#wish-(\d+)$/.exec(location.hash)?.[1])
  if (!list.value.wishes.some(wish => wish.id === id)) return
  open.add(id)
  await folds.reveal(id)
  await nextTick()
  document.getElementById(`wish-${id}`)?.scrollIntoView({ block: 'start' })
})

const warning = useTemplateRef<{ ask: AskTickWarning }>('warning')
provideTickWarning((title, question) => warning.value?.ask(title, question) ?? Promise.resolve(false))

const pictureViewer = useTemplateRef<{ open: ViewPicture }>('pictureViewer')
providePictureViewer((picture, from) => pictureViewer.value?.open(picture, from))
provideGiverNames()
const hasOwnWishes = computed(() => list.value.wishes.some(wish => wish.role === 'owner'))

const goneNotice = ref('')
async function onTickChanged(wish: WishView, reason?: 'gone') {
  goneNotice.value = ''
  await refresh()
  await nextTick()
  if (list.value.wishes.some(other => other.id === wish.id)) return
  if (reason === 'gone') goneNotice.value = t('tick.goneFromList', { title: wish.title })
  keepFocus(wish.id)
}

async function refreshList() {
  await refresh()
  await nextTick()
}

const wishesTitle = useTemplateRef<HTMLElement>('wishesTitle')
async function keepFocus(wishId: number) {
  if (document.activeElement && document.activeElement !== document.body) return
  await folds.reveal(wishId)
  const rowButton = document.querySelector<HTMLElement>(`#wish-${wishId} :is(.wish-toggle, .wish-fold)`)
  ;(rowButton ?? wishesTitle.value)?.focus()
}

async function onWishChanged(wish: WishView) {
  await refresh()
  await nextTick()
  keepFocus(wish.id)
}

const rowMessage = ref<{ wishId: number, title: string, list?: { token: string, title: string } } | null>(null)

async function onAdded(wish: WishView, landed: { token: string, title: string }) {
  goneNotice.value = ''
  rowMessage.value = { wishId: wish.id, title: wish.title, list: landed }
  await refresh()
  await nextTick()
  keepFocus(wish.id)
}

async function onAddRemoved(wish: WishView) {
  goneNotice.value = ''
  rowMessage.value = { wishId: wish.id, title: wish.title }
  await refresh()
  await nextTick()
  if (!list.value.wishes.some(other => other.id === wish.id)) {
    rowMessage.value = null
    goneNotice.value = t('add.removed')
  }
  keepFocus(wish.id)
}

async function deleteWish(wish: WishView, clearForBuyers: boolean) {
  open.delete(wish.id)
  rowMessage.value = null
  changes.cardErrors.delete(wish.id)
  goneNotice.value = ''
  const failed = changes.removeWish(wish.id, wish.title, clearForBuyers)
  await nextTick()
  wishesTitle.value?.focus()
  const failure = await failed
  if (failure === null) return
  changes.cardErrors.set(wish.id, parse(failure).message)
  open.add(wish.id)
  if (document.activeElement !== wishesTitle.value) return
  await nextTick()
  await folds.reveal(wish.id)
  document.querySelector<HTMLElement>(`#wish-${wish.id} :is(.wish-toggle, .wish-fold)`)?.focus()
}

const renaming = ref(false)
const renameField = useTemplateRef<{ focus: (select?: boolean) => void }>('renameField')
const renameButton = useTemplateRef<HTMLButtonElement>('renameButton')

async function startRenaming() {
  renameFailure.value = null
  renaming.value = true
  await nextTick()
  renameField.value?.focus(true)
}

const renameFailure = ref<{ text: string, reason: string } | null>(null)

async function rename(text: string, saved: string): Promise<string | null> {
  const title = cleanText(text, 'line')
  if (title === saved) return null
  renameFailure.value = null
  const failure = await changes.renameList(title)
  if (failure === null) return null
  const parsed = parse(failure)
  const reason = parsed.fields.title ?? parsed.message
  const onTitle = !document.activeElement || document.activeElement === document.body || document.activeElement === renameButton.value
  renameFailure.value = { text, reason }
  renaming.value = true
  await nextTick()
  if (onTitle) renameField.value?.focus()
  return reason
}

async function saveNote(text: string, saved: string): Promise<string | null> {
  const note = cleanText(text, 'text')
  if (note === saved) return null
  const failure = await changes.setNote(note || null)
  if (failure === null) return null
  const parsed = parse(failure)
  return parsed.fields.note ?? parsed.message
}

async function onRenameDone(how: 'enter' | 'escape' | 'blur') {
  renaming.value = false
  if (how === 'blur') return
  await nextTick()
  renameButton.value?.focus()
}

const shared = computed(() => list.value.owners.length > 1)
const { user } = useUserSession()
const otherOwners = computed(() => {
  const others = [...list.value.owners]
  const own = others.indexOf(user.value?.displayName ?? '')
  if (own !== -1) others.splice(own, 1)
  return names(others)
})

const deleteDialog = useTemplateRef<HTMLDialogElement>('deleteDialog')
const leaveDialog = useTemplateRef<HTMLDialogElement>('leaveDialog')
const listError = ref('')
const deleting = ref(false)
const clearForBuyers = ref(false)

function askToDeleteOrLeave() {
  if (deleting.value) return
  clearForBuyers.value = false
  ;(shared.value ? leaveDialog : deleteDialog).value?.showModal()
}

/** The dialog's answer. Escape sets none, and browsers differ on whether it clears the last one. */
function answer(dialog: HTMLDialogElement | null): string {
  const choice = dialog?.returnValue ?? ''
  if (dialog) dialog.returnValue = ''
  return choice
}

// The request follows once what this page was still sending is done: a co-owner removed a moment
// ago may still be on the server's list, which would then refuse to delete a list it thinks is
// shared, and a move or a tick would go to a list that is gone.
const goAway = useLeaving()

function deleteOrLeave(how: 'delete' | 'leave') {
  deleting.value = true
  listError.value = ''
  const at = token.value
  const clear = clearForBuyers.value
  void goAway.leave(`list:${at}`, { title: list.value.title, how }, localePath('/'), () => changes.settled(), () => how === 'delete'
    ? $fetch(`/api/lists/${at}`, { method: 'DELETE', body: { clearForBuyers: clear }, keepalive: true })
    : $fetch(`/api/lists/${at}/leave`, { method: 'POST', keepalive: true }))
}

function onDeleteDialogClose() {
  if (answer(deleteDialog.value) === 'delete' && !deleting.value) deleteOrLeave('delete')
}

function onLeaveDialogClose() {
  if (answer(leaveDialog.value) === 'leave' && !deleting.value) deleteOrLeave('leave')
}

type CoOwner = NonNullable<typeof list.value.coOwners>[number]
const removable = computed(() => (list.value.coOwners ?? []).filter(owner => owner.canRemove))
const removeOwnerDialog = useTemplateRef<HTMLDialogElement>('removeOwnerDialog')
const listActions = useTemplateRef<HTMLElement>('listActions')
const leaving = ref<CoOwner | null>(null)

async function askToRemove(owner: CoOwner) {
  if (deleting.value) return
  leaving.value = owner
  await nextTick()
  removeOwnerDialog.value?.showModal()
}

async function onRemoveOwnerClose() {
  const owner = leaving.value
  if (answer(removeOwnerDialog.value) !== 'remove' || !owner || deleting.value) return
  listError.value = ''
  const failed = changes.removeOwner(owner.id, owner.name)
  await nextTick()
  listActions.value?.querySelector('button')?.focus()
  const failure = await failed
  if (failure === null) return
  listError.value = parse(failure).message
}

type Befriendable = NonNullable<typeof list.value.ownersToBefriend>[number]
const asked = reactive(new Map<number, 'asked' | 'friends'>())
const befriendState = (owner: Befriendable) => asked.get(owner.id) ?? owner.state
const befriending = ref(false)

const ownerParts = computed(() => {
  const askable = list.value.old ? [] : list.value.ownersToBefriend ?? []
  let nth = 0
  return new Intl.ListFormat(locale.value, { type: 'conjunction' }).formatToParts(list.value.owners).map((part) => {
    const owner = part.type === 'element' ? askable[nth++] : undefined
    return { text: part.value, owner: owner && (befriendState(owner) !== 'friends' || asked.has(owner.id)) ? owner : null }
  })
})
const ownersFrame = computed(() => t('list.owners', { names: '\u0000' }).split('\u0000'))

const ownerCard = useTemplateRef<HTMLElement>('ownerCard')
const cardOwner = ref<Befriendable | null>(null)
const cardState = useTemplateRef<HTMLElement>('cardState')

async function openOwnerCard(owner: Befriendable, event: MouseEvent) {
  const card = ownerCard.value
  // Kept now: an event forgets what it was on once its handler has waited for something.
  const name = event.currentTarget as HTMLElement
  const byKeyboard = event.detail === 0
  if (!card) return
  if (card.matches(':popover-open')) {
    const same = cardOwner.value?.id === owner.id
    card.hidePopover()
    if (same) return
  }
  cardOwner.value = owner
  bandError.value = ''
  await nextTick()
  card.showPopover({ source: name })
  if (byKeyboard) card.querySelector<HTMLElement>('button, [tabindex]')?.focus()
}

async function befriend(owner: Befriendable) {
  if (befriending.value) return
  befriending.value = true
  bandError.value = ''
  asked.set(owner.id, 'asked')
  await nextTick()
  cardState.value?.focus()
  try {
    const answered = await changes.track($fetch<{ state: 'asked' | 'friends' }>(`/api/lists/${token.value}/friend-requests`, { method: 'POST', body: { owner: owner.id } }))
    asked.set(owner.id, answered.state)
  }
  catch (error) {
    const onLine = document.activeElement === cardState.value
    asked.delete(owner.id)
    bandError.value = parse(error).message
    await nextTick()
    if (onLine) ownerCard.value?.querySelector<HTMLElement>('button')?.focus()
  }
  finally {
    befriending.value = false
  }
}

const shareSheet = useTemplateRef<{ open: (how: 'share' | 'invite', from?: HTMLElement | null) => void }>('shareSheet')
function openListShare(how: 'share' | 'invite', event: Event) {
  bandError.value = ''
  shareSheet.value?.open(how, event.currentTarget as HTMLElement)
}

const newLinkDialog = useTemplateRef<HTMLDialogElement>('newLinkDialog')
const relinking = ref(false)
const relinkedTo = useState<string | null>('list-relinked-to', () => null)
const justRelinked = relinkedTo.value === token.value
const relinkedLine = useTemplateRef<HTMLElement>('relinkedLine')
if (justRelinked) {
  onMounted(() => relinkedLine.value?.focus())
  onBeforeUnmount(() => (relinkedTo.value = null))
}

const shownFriends = ref(0)

async function askForNewLink() {
  if (relinking.value) return
  try {
    const answered = await $fetch<{ friends: { shown: boolean }[] }>(`/api/lists/${token.value}/friends`)
    shownFriends.value = answered.friends.filter(friend => friend.shown).length
  }
  catch {
    shownFriends.value = 0
  }
  newLinkDialog.value?.showModal()
}

async function onNewLinkClose() {
  if (answer(newLinkDialog.value) !== 'relink' || relinking.value) return
  relinking.value = true
  listError.value = ''
  try {
    await changes.settled()
    const made = await $fetch<{ token: string }>(`/api/lists/${token.value}/new-link`, { method: 'POST' })
    relinkedTo.value = made.token
    await navigateTo(localePath(`/l/${made.token}`), { replace: true })
  }
  catch (error) {
    listError.value = parse(error).message
  }
  finally {
    relinking.value = false
  }
}

const bandError = ref('')

const rows = new Map<number, RowControl>()
function rowRef(id: number, row: unknown) {
  if (row) rows.set(id, row as RowControl)
  else rows.delete(id)
}
const isGot = (wish: WishView) => list.value.viewerOwnsList && isAllGot(wish)
const edit = useListEdit({ token: () => token.value, wishes: () => wishes.value, sections: () => list.value.sections, refresh, open, rows, removeWishes: changes.removeWishes, real: changes.current, aside: wish => isGot(wish) })
const { editing, selected } = edit
changes.onSettle((from, to) => {
  if (typeof from !== 'number') return
  const real = to as number | null
  edit.swap('wish', from, real)
  edit.swap('section', from, real)
  if (movingId.value === from) movingId.value = real
  if (menuSectionId.value === from) menuSectionId.value = real
})
const editButton = useTemplateRef<HTMLButtonElement>('editButton')
const editCount = useTemplateRef<HTMLElement>('editCount')

const editBar = useTemplateRef<HTMLElement>('editBar')
useEditBarHeight(editBar)

async function startEditing(wishId?: number) {
  if (!(await edit.enter(wishId))) return false
  listError.value = ''
  await nextTick()
  const box = wishId === undefined ? null : document.getElementById(`pick-${wishId}`)
  ;(box ?? editCount.value)?.focus()
  return true
}

async function stopEditing() {
  edit.leave()
  await nextTick()
  ;(editButton.value ?? wishesTitle.value)?.focus({ preventScroll: true })
}

function onEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !editing.value || document.querySelector('dialog[open], :popover-open')) return
  stopEditing()
}
onMounted(() => document.addEventListener('keydown', onEscape))
onBeforeUnmount(() => document.removeEventListener('keydown', onEscape))

const shareDialog = useTemplateRef<{ open: (purpose?: SharePurpose) => Promise<void> }>('shareDialog')
const shareIds = ref<number[]>([])

async function openShare(wishIds: number[], purpose?: SharePurpose) {
  bandError.value = ''
  shareIds.value = (await Promise.all(wishIds.map(id => changes.real(id)))).filter(id => id !== null)
  if (!shareIds.value.length) return
  // The dialog takes its wishes when it opens: let it have these first.
  await nextTick()
  await shareDialog.value?.open(purpose)
}

// One button for the ticked wishes: a copy, together with someone, or on another list of one's own.
function share() {
  if (!selected.size || edit.busy.value) return
  const chosen = edit.chosen()
  const owned = chosen.filter(wish => wish.role === 'owner')
  openShare(chosen.map(wish => wish.id), {
    to: 'both',
    there: owned.length === 1 ? owned[0]!.otherLists.map(list => list.token) : [],
    listsHidden: owned.some(wish => wish.otherLists.length && !wish.listsShown),
    ownersHidden: owned.some(wish => wish.hideOwners),
  })
}

async function openLink(chosen: WishView[]) {
  const owned = chosen.filter(wish => wish.role === 'owner')
  await openShare(owned.map(wish => wish.id), {
    to: 'link',
    there: owned.length === 1 ? owned[0]!.otherLists.map(list => list.token) : [],
    listsHidden: owned.some(wish => wish.otherLists.length && !wish.listsShown),
    ownersHidden: owned.some(wish => wish.hideOwners),
  })
}

async function onPlaced(wishIds: number[], landed: { token: string, title: string, placed: number }) {
  const [only] = wishIds
  const wish = wishIds.length === 1 && !editing.value ? list.value.wishes.find(one => one.id === only) : undefined
  if (wish) return onAdded(wish, landed)
  await refresh()
  barNote.value = t('place.done', { n: landed.placed, list: landed.title }, landed.placed)
  say(() => barNote.value)
}

function onShareClose(made: boolean) {
  if (made && editing.value) stopEditing()
}

const { order } = edit

// While editing, what the owner already got is left out: there is nothing to do with it there.
const blocks = computed(() => editing.value || edit.orderPending.value
  ? blocksInSequence(order.value, editing.value ? wishes.value.filter(wish => !isGot(wish)) : wishes.value, list.value.sections)
  : blocksOf(wishes.value, list.value.sections))

// What the owner got stands in a folded group at the end; while they edit the list it is left out.
// Someone else's list never has that group: there a joint wish that is in is left out.
// A wish goes there once its check has landed and its row is closed, so nothing disappears from
// under the hand; the same goes for the way back.
const filed = reactive(new Set(wishes.value.filter(isGot).map(wish => wish.id)))
const toFile = computed(() => wishes.value.filter(wish => isGot(wish) && !filed.has(wish.id) && !open.has(wish.id)).map(wish => wish.id))
const toReturn = computed(() => wishes.value.filter(wish => !isGot(wish) && filed.has(wish.id) && !open.has(wish.id)).map(wish => wish.id))
// A gift that is taken off stays drawn until its row and what it goes back to can move as one.
const gifts = computed(() => (list.value.viewerOwnsList ? gotGifts(wishes.value) : []))
const listed = shallowRef(gifts.value)
const takenOff = computed(() => listed.value.filter(({ gift }) => !gifts.value.some(one => one.gift.id === gift.id)))
const shownGifts = computed(() => {
  if (!takenOff.value.length) return gifts.value
  const now = new Map(gifts.value.map(one => [one.gift.id, one]))
  const kept = listed.value.map(one => now.get(one.gift.id) ?? one)
  return [...gifts.value.filter(one => !kept.includes(one)), ...kept]
})
watch(gifts, () => {
  if (!takenOff.value.length) listed.value = gifts.value
})
const LANDING = 1100
let filing: ReturnType<typeof setTimeout> | undefined
watch(() => toFile.value.join(), (ids) => {
  clearTimeout(filing)
  if (ids) filing = setTimeout(fileGot, LANDING)
})
// On the way back there is no check to watch land, so it goes at once.
const RETRY = 50
let returning: ReturnType<typeof setTimeout> | undefined
watch(() => [...toReturn.value, ...takenOff.value.map(({ gift }) => gift.id)].join(), (ids) => {
  clearTimeout(returning)
  if (ids) returnWishes()
}, { flush: 'post' })
onBeforeUnmount(() => {
  clearTimeout(filing)
  clearTimeout(returning)
})
const focusedRow = () => document.activeElement?.closest('.wish-row')?.id
function focusMoved(row: string | undefined) {
  if (!row || (document.activeElement && document.activeElement !== document.body)) return
  const box = document.querySelector<HTMLElement>(`#${row}`)
  ;(box?.checkVisibility() ? box.querySelector<HTMLElement>('.wish-tick :is(input, button)') : document.querySelector<HTMLElement>('.wish-group.got-group .wish-group-fold'))?.focus({ preventScroll: true })
}
async function returnWishes() {
  if (!changes.idle()) {
    returning = setTimeout(returnWishes, RETRY)
    return
  }
  const ids = toReturn.value
  const wishOfGift = new Map(takenOff.value.map(({ wish, gift }) => [`got-${gift.id}`, `wish-${wish.id}`]))
  const giftOfWish = new Map([...wishOfGift].map(([gift, wish]) => [wish, gift]))
  const row = focusedRow()
  const focused = row && (wishOfGift.get(row) ?? row)
  const change = async () => {
    for (const id of ids) filed.delete(id)
    listed.value = gifts.value
    await nextTick()
    focusMoved(focused)
  }
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return change()
  const moved = new Set(ids.map(id => `wish-${id}`))
  await glide({
    elements: () => [...document.querySelectorAll<HTMLElement>('.wish-lists :is(.wish-row, .wish-add, .wish-group-head)')],
    keyOf: element => element.dataset.orderKey ?? `${element.classList[0]} ${element.closest('.wish-group')?.querySelector<HTMLElement>('.wish-group-head')?.dataset.orderKey ?? ''}`,
    change,
    lifted: key => moved.has(key),
    cameFrom: key => giftOfWish.get(key),
  })
}
async function fileGot() {
  // A row that moves is made anew, and its tick with it: not while a press is on its way.
  if (!changes.idle()) {
    filing = setTimeout(fileGot, LANDING)
    return
  }
  const ids = toFile.value
  const focused = focusedRow()
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!still) {
    await Promise.all(ids.map((id) => {
      const row = document.getElementById(`wish-${id}`)
      if (!row?.offsetHeight) return
      row.style.overflow = 'clip'
      return row.animate(
        [{ blockSize: `${row.offsetHeight}px`, opacity: 1, translate: '0 0' }, { blockSize: '0px', opacity: 0, translate: '0 1.5rem' }],
        { duration: 400, easing: 'cubic-bezier(0.65, 0, 0.25, 1)', fill: 'forwards' },
      ).finished.catch(() => {})
    }))
  }
  // Unchecked while it folded away: then it stays.
  for (const id of ids) if (wishes.value.some(wish => wish.id === id && isGot(wish))) filed.add(id)
  await nextTick()
  focusMoved(focused)
}

const laidOut = computed(() => editing.value
  ? blocks.value
  : withGotLast(blocks.value, id => filed.has(id), shownGifts.value, t('got.group')))
const gotCount = (n: number) => t('got.count', n)
const shownBlocks = computed(() => laidOut.value.filter(block => !block.section || canManage.value || block.wishes.length))
const budgeted = computed(() => {
  const limits = budget.value
  if (limits === null) return null
  const kept = shownBlocks.value.map(block => ({ block, ...withinBudget(block.wishes, limits, rates.value, id => open.has(id)) }))
  return {
    blocks: kept
      .map(({ block, wishes: left, fits, unknown }) => ({ ...block, wishes: left, unpricedFrom: fits && unknown ? left[fits]!.id : null }))
      .filter(block => !block.section || block.wishes.length || block.got?.length),
    fits: kept.reduce((sum, { fits }) => sum + fits, 0),
    total: kept.reduce((sum, { block }) => sum + block.wishes.length, 0),
  }
})
const pageBlocks = computed(() => budgeted.value?.blocks ?? shownBlocks.value.map(block => ({ ...block, unpricedFrom: null })))
const budgetStatus = computed(() => {
  const now = budgeted.value
  return now ? t('budget.fits', { n: now.fits, total: now.total }, now.fits) : ''
})
const folds = useSectionFolds({ blocks: () => laidOut.value, editing: () => editing.value, keyOf: changes.keyOf })
const sectionsShown = computed(() => blocks.value.flatMap(block => block.section ?? []))

const wishArea = useTemplateRef<HTMLElement>('wishArea')
const sectionControls = new Map<number, { rename: () => Promise<void> }>()
function sectionRef(section: ListSection | null, control: unknown) {
  if (!section) return
  if (control) sectionControls.set(section.id, control as { rename: () => Promise<void> })
  else sectionControls.delete(section.id)
}
const drag = useDragReorder({
  list: wishArea,
  order,
  move: edit.move,
  onDrop: () => edit.saveOrder(),
  // After the press that ended it: opened inside that press, the menu would count it as a
  // press outside itself and close again.
  onTap: id => setTimeout(() => openMoveMenu(id, false)),
  liftSection: onSectionLift,
  dropSection: onSectionDrop,
})

// While a request changes the list (`edit.busy`) nothing moves: the request saves the order on
// screen first, and a move meanwhile would be lost or undo it.
function onHandleDown(wishId: number, event: PointerEvent) {
  if (edit.busy.value) return
  drag.start(wishId, event, { tap: true })
}

const MOVES = { top: 'moveTop', up: 'moveUp', down: 'moveDown', bottom: 'moveBottom' } as const
const STEPS = Object.keys(MOVES) as Step[]
const moveMenu = useTemplateRef<HTMLElement>('moveMenu')
const movingId = ref<number | null>(null)
const moveMenuOpen = ref(false)
const movingWish = computed(() => wishes.value.find(wish => wish.id === movingId.value) ?? null)
const handleOf = (wishId: number) => document.querySelector<HTMLElement>(`#wish-${wishId} .wish-handle`)

async function openMoveMenu(wishId: number, byKeyboard: boolean) {
  const menu = moveMenu.value
  if (!menu || !editing.value) return
  if (menu.matches(':popover-open')) {
    const same = movingId.value === wishId
    menu.hidePopover()
    if (same) return
  }
  movingId.value = wishId
  await nextTick()
  const handle = handleOf(wishId)
  if (!handle) return
  menu.showPopover({ source: handle })
  if (byKeyboard) menu.querySelector<HTMLElement>('button:not([aria-disabled="true"])')?.focus()
}

function onHandleClick(wishId: number, event: MouseEvent) {
  if (event.detail === 0) openMoveMenu(wishId, true)
}

function onMoveMenuToggle(event: Event) {
  moveMenuOpen.value = (event as ToggleEvent).newState === 'open'
}

async function moveWishTo(wish: WishView, next: ListSequence, focusVisible = true) {
  edit.arrange(next)
  edit.saveOrder({ delay: 400 })
  announcePlace(wish)
  await nextTick()
  const handle = handleOf(wish.id)
  handle?.closest('li')?.scrollIntoView({ block: 'nearest' })
  if (handle && document.activeElement !== handle) handle.focus({ preventScroll: true, focusVisible } as FocusOptions)
}

function chooseMove(step: Step, event: MouseEvent) {
  const wish = movingWish.value
  const next = wish ? wishStep(order.value, wish.id, step) : null
  if (!wish || !next || edit.busy.value) return
  handleOf(wish.id)?.focus({ preventScroll: true, focusVisible: event.detail === 0 } as FocusOptions)
  moveMenu.value?.hidePopover()
  moveWishTo(wish, next, event.detail === 0)
}

watch([editing, movingWish], ([on, wish]) => {
  if ((!on || !wish) && moveMenu.value?.matches(':popover-open')) moveMenu.value.hidePopover()
})

const longPress = useLongPress(wishArea, {
  enabled: () => canManage.value,
  onPress: async (wishId, event) => {
    if (editing.value) {
      if (!edit.busy.value) drag.start(wishId, event)
      return
    }
    const top = () => document.getElementById(`wish-${wishId}`)?.getBoundingClientRect().top ?? 0
    const before = top()
    if (!(await startEditing(wishId))) return
    window.scrollBy({ top: top() - before, behavior: 'instant' })
    if (longPress.isHeld(event.pointerId) && !edit.busy.value) drag.start(wishId, event)
  },
})

// What a move or a change to the groups did, said a moment later, so the refocused handle
// doesn't drown it.
const orderStatus = ref('')
let statusTimer: ReturnType<typeof setTimeout> | undefined
function say(text: () => string) {
  orderStatus.value = ''
  clearTimeout(statusTimer)
  statusTimer = setTimeout(() => (orderStatus.value = text()), 300)
}
onBeforeUnmount(() => clearTimeout(statusTimer))

function announcePlace(wish: WishView) {
  say(() => {
    const place = placeOf(order.value, wish.id, list.value.sections)
    if (!place) return ''
    const where = { title: wish.title, n: place.n, total: place.total }
    return place.section ? t('listEdit.positionIn', { ...where, group: place.section.title }) : t('listEdit.position', where)
  })
}

async function onHandleKey(wish: WishView, event: KeyboardEvent) {
  const step = event.key === 'ArrowUp' ? 'up' : event.key === 'ArrowDown' ? 'down' : null
  if (!step) return
  event.preventDefault()
  if (edit.busy.value) return
  const next = wishStep(order.value, wish.id, step)
  if (next) await moveWishTo(wish, next)
}

const barNote = ref('')
// The bar's buttons are only there while something is ticked: whoever pressed one keeps their place.
const barActions = useTemplateRef<HTMLElement>('barActions')
watch(() => selected.size, (size) => {
  if (size || !barActions.value?.contains(document.activeElement)) return
  void nextTick(() => editCount.value?.focus())
}, { flush: 'pre' })
watch(editing, () => (barNote.value = ''))


type SectionChoice = { section: number | null } | { title: string }
const sectionChoice = useTemplateRef<{ ask: (sections: ListSection[], n: number) => Promise<SectionChoice | null> }>('sectionChoice')

async function putInNewSection(wishIds: number[], title: string) {
  const added = changes.addSection(title)
  const id = added.id
  const done = edit.reports(added.done)
  await nextTick()
  const base = order.value.includes(`section-${id}`) ? order.value : [...order.value, `section-${id}`]
  edit.arrange(putWishes(base, wishIds, id))
  edit.saveOrder()
  const n = wishIds.length
  const said = t('listEdit.putDone', { n, group: title }, n)
  barNote.value = said
  say(() => barNote.value)
  const failure = await done
  if (failure === null) return
  if (barNote.value === said) barNote.value = ''
  edit.error.value = parse(failure).message
}

async function putInSection() {
  if (!selected.size || edit.busy.value) return
  const chosenIds = edit.chosen().map(wish => wish.id)
  const chosen = await sectionChoice.value?.ask(sectionsShown.value, chosenIds.length)
  if (!chosen) return
  barNote.value = ''
  edit.error.value = ''
  edit.orderError.value = ''
  if ('title' in chosen) return putInNewSection(currentIds(chosenIds, changes.current), chosen.title)
  await edit.hold(async () => {
    await edit.orderSaved()
    await refreshList()
    if (edit.orderPending.value) await edit.orderSaved()
    const sectionId = chosen.section === null ? null : changes.current(chosen.section)
    const wishIds = currentIds(chosenIds, changes.current)
    const section = sectionId === null ? null : list.value.sections.find(other => other.id === sectionId) ?? null
    const n = chosenIds.length
    if (chosen.section !== null && (sectionId === null || !section || !order.value.includes(`section-${sectionId}`))) {
      edit.error.value = t('listEdit.putGone', { n }, n)
      return
    }
    const next = putWishes(order.value, wishIds, sectionId)
    if (next.join() !== order.value.join()) {
      edit.arrange(next)
      edit.saveOrder()
      await edit.orderSaved()
    }
    if (edit.orderError.value) return
    const onList = wishIds.filter(id => order.value.includes(`wish-${id}`))
    const there = onList.filter(id => (placeOf(order.value, id, list.value.sections)?.section?.id ?? null) === sectionId)
    if (!onList.length || there.length < onList.length) {
      edit.error.value = t('listEdit.putFailed', { n }, n)
      return
    }
    barNote.value = section ? t('listEdit.putDone', { n: there.length, group: section.title }, there.length) : t('listEdit.putDoneNone', { n: there.length }, there.length)
    say(() => barNote.value)
  })
}

watch([edit.error, edit.orderError], ([error, orderError]) => {
  if (error || orderError) barNote.value = ''
})

const sectionMenu = useTemplateRef<{ open: (source: HTMLElement, byKeyboard: boolean) => void, hide: () => void, isOpen: () => boolean }>('sectionMenu')
const menuSectionId = ref<number | null>(null)
const sectionMenuOpen = ref(false)
const menuSection = computed(() => list.value.sections.find(section => section.id === menuSectionId.value) ?? null)
const sectionHandleOf = (sectionId: number) => document.querySelector<HTMLElement>(`[data-order-key="section-${sectionId}"] .wish-group-handle`)
const menuSteps = computed(() => Object.fromEntries(STEPS.map(step => [step, menuSectionId.value !== null && !edit.busy.value && sectionStep(order.value, menuSectionId.value, step) !== null])) as Record<Step, boolean>)
const isFoldedForAll = (section: ListSection) => section.folded

// Pressing the handle of the open menu closes it before the click comes (a press outside a
// popover closes it): that click then leaves it closed rather than opening it again.
let pressedOpen: number | null = null
function onSectionHandleDown(section: ListSection, event: PointerEvent) {
  pressedOpen = sectionMenu.value?.isOpen() && menuSectionId.value === section.id ? section.id : null
  if (!edit.busy.value) drag.startSection(section.id, event)
}

function onSectionLift(sectionId: number) {
  pressedOpen = null
  sectionMenu.value?.hide()
  const section = list.value.sections.find(other => other.id === sectionId)
  if (section) say(() => t('listEdit.sectionPicked', { title: section.title }))
}

function onSectionDrop(sectionId: number, to: number | null): boolean {
  const section = list.value.sections.find(other => other.id === sectionId)
  const next = to === null || edit.busy.value ? null : moveSection(order.value, sectionId, to)
  const handle = sectionHandleOf(sectionId)
  const focused = handle !== null && document.activeElement === handle
  if (next) {
    edit.arrange(next)
    edit.saveOrder()
    if (focused) {
      nextTick(() => {
        const moved = sectionHandleOf(sectionId)
        if (moved && document.activeElement !== moved) moved.focus({ preventScroll: true, focusVisible: false } as FocusOptions)
      })
    }
  }
  if (section) announceSectionPlace(section)
  return next !== null
}

function announceSectionPlace(section: ListSection) {
  say(() => {
    const place = sectionPlaceOf(order.value, section.id)
    return place ? t('listEdit.sectionPosition', { title: section.title, ...place }) : ''
  })
}

async function openSectionMenu(section: ListSection, event: MouseEvent) {
  const menu = sectionMenu.value
  const wasOpen = pressedOpen === section.id
  pressedOpen = null
  if (!menu || !editing.value) return
  if (menu.isOpen()) {
    const same = menuSectionId.value === section.id
    menu.hide()
    if (same) return
  }
  else if (wasOpen) {
    return
  }
  menuSectionId.value = section.id
  await nextTick()
  const handle = sectionHandleOf(section.id)
  if (handle) menu.open(handle, event.detail === 0)
}

async function moveSectionTo(section: ListSection, next: ListSequence, focusVisible = true) {
  edit.arrange(next)
  edit.saveOrder({ delay: 400 })
  announceSectionPlace(section)
  await nextTick()
  const handle = sectionHandleOf(section.id)
  handle?.closest('.wish-group')?.scrollIntoView({ block: 'nearest' })
  if (handle && document.activeElement !== handle) handle.focus({ preventScroll: true, focusVisible } as FocusOptions)
}

async function onSectionHandleKey(section: ListSection, event: KeyboardEvent) {
  const step = event.key === 'ArrowUp' ? 'up' : event.key === 'ArrowDown' ? 'down' : null
  if (!step) return
  event.preventDefault()
  if (edit.busy.value) return
  const next = sectionStep(order.value, section.id, step)
  if (next) await moveSectionTo(section, next)
}

function chooseSectionStep(step: Step, event: MouseEvent) {
  const section = menuSection.value
  const next = section ? sectionStep(order.value, section.id, step) : null
  if (!section || !next || edit.busy.value) return
  sectionHandleOf(section.id)?.focus({ preventScroll: true, focusVisible: event.detail === 0 } as FocusOptions)
  sectionMenu.value?.hide()
  moveSectionTo(section, next, event.detail === 0)
}

async function toggleFoldedForAll(close: boolean) {
  const section = menuSection.value
  if (!section) return
  const folded = !isFoldedForAll(section)
  edit.error.value = ''
  const failed = edit.reports(changes.foldSection(section.id, folded))
  if (close) {
    sectionHandleOf(section.id)?.focus()
    sectionMenu.value?.hide()
  }
  const failure = await failed
  if (failure !== null) edit.error.value = parse(failure).message
}

const sectionDelete = useTemplateRef<{ ask: (title: string, wishes?: number, elsewhere?: boolean) => Promise<{ withWishes: boolean, clearForBuyers: boolean } | null> }>('sectionDelete')

async function deleteSection() {
  const section = menuSection.value
  if (!section) return
  sectionHandleOf(section.id)?.focus()
  sectionMenu.value?.hide()
  const inIt = blocks.value.find(block => block.section?.id === section.id)?.wishes ?? []
  const choice = await sectionDelete.value?.ask(section.title, inIt.length, inIt.some(wish => wish.role === 'owner' && wish.alsoElsewhere))
  if (!choice) return
  const unticked = choice.withWishes ? inIt.map(wish => wish.id).filter(id => selected.delete(id)) : []
  const keys = order.value.filter(key => key.startsWith('section-'))
  const at = keys.indexOf(`section-${section.id}`)
  const neighbour = keys[at + 1] ?? keys[at - 1]
  edit.error.value = ''
  barNote.value = ''
  const failed = edit.reports(changes.deleteSection(section.id, section.title, choice, edit.hold))
  await nextTick()
  const next = neighbour ? sectionHandleOf(Number(neighbour.slice('section-'.length))) : null
  ;(next ?? editCount.value)?.focus()
  const failure = await failed
  if (failure === null) return
  edit.error.value = parse(failure).message
  if (!editing.value) return
  for (const id of unticked) {
    const now = changes.current(id)
    if (now !== null && wishes.value.some(wish => wish.id === now)) selected.add(now)
  }
}

watch([editing, menuSection], ([on, section]) => {
  if (!on || !section) sectionMenu.value?.hide()
})

const editDeleteDialog = useTemplateRef<HTMLDialogElement>('editDeleteDialog')
const chosenElsewhere = computed(() => edit.chosen().some(wish => wish.role === 'owner' && wish.alsoElsewhere))

function askToDeleteChosen() {
  if (!selected.size || edit.busy.value) return
  clearForBuyers.value = false
  editDeleteDialog.value?.showModal()
}

async function onEditDeleteClose() {
  if (answer(editDeleteDialog.value) !== 'delete') return
  void edit.deleteSelected({ clearForBuyers: clearForBuyers.value })
  await nextTick()
  editCount.value?.focus()
}

const importDialog = useTemplateRef<{ open: () => Promise<void> }>('importDialog')
const importStatus = ref('')
let coversTimer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(coversTimer))

async function onImported(count: number) {
  importStatus.value = t('import.added', { n: count }, count)
  await refresh()
  clearTimeout(coversTimer)
  coversTimer = setTimeout(() => {
    if (list.value.wishes.some(wish => wish.urls.length && !wish.image)) refresh()
  }, 8000)
}

const addPlace = (section: ListSection | null) => `wishes:${section ? changes.keyOf(section.id) : ''}`

async function addWish(title: string, section: ListSection | null) {
  if (section) folds.unfold(section)
  const failure = await changes.addWish(title, section?.id ?? null).done
  if (failure === null) return
  changes.refused(addPlace(section), title, failure, 'title')
  const now = section && list.value.sections.find(other => changes.keyOf(other.id) === changes.keyOf(section.id))
  if (now) folds.unfold(now)
}

function noteLine(place: string, refused: Refused[]) {
  const last = refused.at(-1)
  const words = { title: last?.about ?? '', reason: last?.reason ?? '' }
  const wishId = Number(place.slice('notes:'.length))
  if (list.value.wishes.some(wish => wish.id === wishId)) return [t('notes.refused', words)]
  return refused.map(one => t('notes.refusedGone', { ...words, text: one.text }))
}
const refusedLines = computed(() => unclaimed(changes.drafts).flatMap(({ place, refused }) => place.startsWith('notes:')
  ? noteLine(place, refused)
  : refused.map(one => t('list.addRefused', { title: one.text, reason: one.reason }))))
watch(() => [[...changes.drafts.held.keys()], list.value.sections.map(section => changes.keyOf(section.id))] as const, ([places, groups]) => {
  for (const place of places) {
    if (!place.startsWith('wishes:') || place === 'wishes:' || groups.some(key => place === `wishes:${key}`)) continue
    for (const one of takeBack(changes.drafts, place)) giveBack(changes.drafts, 'wishes:', one)
  }
})

const sectionError = ref('')
// Beside the first "Voeg iets toe": another way to add, and one is enough on a list with groups.
const importBlock = computed(() => pageBlocks.value.find(block => block.section?.id !== GOT_SECTION) ?? null)
const addSectionButton = useTemplateRef<HTMLButtonElement>('addSectionButton')

async function addSection() {
  sectionError.value = ''
  const { id, done } = changes.addSection(t('list.newSection'))
  await nextTick()
  await sectionControls.get(id)?.rename()
  const failure = await done
  if (failure === null) return
  sectionError.value = parse(failure).message
  await nextTick()
  if (!document.activeElement || document.activeElement === document.body) (addSectionButton.value ?? wishesTitle.value)?.focus()
}
</script>

<template>
  <div>
    <PageHead :title="list.title">
      <template v-if="!list.viewerOwnsList && owners" #lead>
        <p class="lead">
          {{ ownersFrame[0] }}<template v-for="(part, index) in ownerParts" :key="index"><button
            v-if="part.owner"
            type="button"
            class="owner-name"
            aria-haspopup="dialog"
            :style="cardOwner?.id === part.owner.id ? 'anchor-name: --owner-name' : undefined"
            @click="openOwnerCard(part.owner, $event)"
          >{{ part.text }}</button><template v-else>{{ part.text }}</template></template>{{ ownersFrame[1] }}
        </p>
      </template>
      <template v-if="canManage" #title>
        <h1 v-if="!renaming">
          <button ref="renameButton" type="button" class="title-edit" aria-describedby="list-rename-hint" @click="startRenaming">{{ list.title }}</button>
        </h1>
        <template v-else>
          <h1 class="visually-hidden">{{ list.title }}</h1>
          <EditableText
            ref="renameField"
            class="title-edit-field"
            :value="list.title"
            :label="t('list.renameLabel')"
            :save="rename"
            :maxlength="80"
            instant
            :failure="renameFailure"
            @done="onRenameDone"
          />
        </template>
        <span id="list-rename-hint" class="visually-hidden">{{ t('list.rename') }}</span>
      </template>
      <template #actions>
        <artui-button v-if="!list.deleted && !list.old">
          <button data-variant="secondary" type="button" @click="openListShare('share', $event)"><AppIcon name="share" />{{ t('share.open') }}</button>
        </artui-button>
        <FollowList v-if="list.following !== undefined && !gone" icon="bell" :url="`/api/lists/${list.token}/follow`" :following="list.following" :words="{ started: t('follow.started'), startedHint: t('follow.startedHint'), stopped: t('follow.stopped') }" />
        <template v-if="canManage">
          <artui-button v-if="!editing">
            <button data-variant="secondary" ref="editButton" type="button" @click="startEditing()"><AppIcon name="pencil" />{{ t('listEdit.start') }}</button>
          </artui-button>
          <p v-if="bandError" class="form-message" role="alert">{{ bandError }}</p>
        </template>
      </template>
    </PageHead>

    <section class="band section" data-paint="1" aria-labelledby="wishes-title">
      <div class="inner">
        <div class="section-head">
          <h2 id="wishes-title" ref="wishesTitle" class="section-title" tabindex="-1">{{ t('list.wishes') }}</h2>
          <div v-if="canManage && !list.old" class="list-note">
            <EditableText
              kind="text"
              show-label
              :value="list.note ?? ''"
              :label="t('list.note')"
              :placeholder="t('list.noteEmpty')"
              :save="saveNote"
              :maxlength="1000"
              instant
            />
          </div>
          <div v-else-if="list.note && !list.old && !list.deleted" class="list-note">
            <p class="wish-label">{{ t('list.note') }}</p>
            <p class="list-note-text">{{ list.note }}</p>
          </div>
          <div v-if="canBudget" class="budget">
            <artui-button v-if="!budgetOpen">
              <button data-variant="quiet" data-size="s" ref="budgetButton" type="button" @click="openBudget">{{ t('budget.open') }}</button>
            </artui-button>
            <BudgetSlider v-else ref="budgetSlider" :range="{ from: budget?.from ?? null, to: budget?.to ?? null }" :stops="stops" :currency="currency" @change="range = $event" @clear="closeBudget" />
            <p class="visually-hidden" role="status">{{ budgetSaid }}</p>
          </div>
        </div>
        <div class="section-body">
          <p v-if="gone && !list.old" class="form-message" role="alert">
            {{ t('list.gone') }} <NuxtLink :to="localePath('/')">{{ t('error.home') }}</NuxtLink>
          </p>
          <p v-if="justRelinked" ref="relinkedLine" class="form-message" role="status" tabindex="-1">{{ t('list.newLinkDone') }}</p>
          <p v-if="list.old" class="form-message" role="status">{{ gone ? t('list.oldLinkDone') : t('list.oldLink') }}</p>
          <p v-else-if="list.deleted" class="form-message">
            {{ owners ? t('list.deleted', { names: owners, days: KEPT_FOR_BUYERS_DAYS }, list.owners.length) : t('list.deletedNobody', { days: KEPT_FOR_BUYERS_DAYS }) }}
          </p>
          <template v-else>
            <p v-if="!list.owners.length" class="form-message">{{ t('list.ownerless') }}</p>
            <p v-if="drew" class="form-message">{{ t('santa.onList', { names: drew }) }}</p>
            <p v-if="!wishes.length && !canManage" class="muted">{{ t('list.empty') }}</p>
          </template>
          <p v-if="goneNotice" class="form-message" role="alert">{{ goneNotice }}</p>
          <p v-for="(line, index) in refusedLines" :key="index" class="form-message" role="alert">{{ line }}</p>
          <div v-if="editing" ref="editBar" class="joint-bar" role="group" :aria-label="t('listEdit.label')">
            <p ref="editCount" class="joint-bar-count" role="status" tabindex="-1">
              {{ wishes.length ? t('listEdit.selected', { n: selected.size }, selected.size) : t('list.empty') }}
            </p>
            <artui-button>
              <button data-size="s" type="button" @click="stopEditing">{{ t('listEdit.done') }}</button>
            </artui-button>
            <div v-if="selected.size" ref="barActions" class="joint-bar-actions">
              <artui-button>
                <button data-variant="secondary" data-size="s" type="button" :aria-disabled="!selected.size || edit.busy.value || undefined" @click="askToDeleteChosen">{{ t('listEdit.delete') }}</button>
              </artui-button>
              <artui-button>
                <button data-variant="secondary" data-size="s" type="button" :aria-disabled="!selected.size || edit.busy.value || undefined" @click="share">{{ t('joint.make') }}</button>
              </artui-button>
              <artui-button>
                <button data-variant="secondary" data-size="s" type="button" :aria-disabled="!selected.size || edit.busy.value || undefined" @click="putInSection">{{ t('listEdit.putInSection') }}</button>
              </artui-button>
            </div>
            <p v-if="barNote" class="joint-bar-note">{{ barNote }}</p>
            <p v-if="edit.error.value" class="form-message" role="alert">{{ edit.error.value }}</p>
            <p v-if="edit.orderError.value" class="form-message" role="alert">{{ edit.orderError.value }}</p>
          </div>
          <p v-if="!editing && edit.error.value" class="form-message" role="alert">{{ edit.error.value }}</p>
          <p v-if="!editing && edit.orderError.value" class="form-message" role="alert">{{ edit.orderError.value }}</p>
          <p v-if="editing" class="visually-hidden" role="status">{{ orderStatus }}</p>
          <p v-if="editing" id="order-help" class="visually-hidden">{{ t('listEdit.moveHelp') }}</p>
          <p v-if="editing" id="section-help" class="visually-hidden">{{ t('listEdit.moveSectionHelp') }}</p>
          <div ref="wishArea" class="wish-lists">
            <WishGroup
              v-for="block in pageBlocks"
              :key="block.section ? changes.keyOf(block.section.id) : 'none'"
              :ref="control => sectionRef(block.section, control)"
              :class="{ 'got-group': block.section?.id === GOT_SECTION }"
              :section="block.section"
              :count="block.wishes.length"
              :count-words="block.got && gotCount(block.wishes.length + block.got.reduce((sum, { gift }) => sum + gift.quantity, 0))"
              :folded="!!block.section && folds.isFolded(block.section)"
              :token="list.token"
              :refresh="refreshList"
              :manage="canManage && block.section?.id !== GOT_SECTION"
              :edit-mode="editing"
              @toggle="block.section && folds.toggle(block.section)"
              @found="block.section && folds.unfold(block.section)"
            >
              <template v-if="block.section" #handle>
                <button
                  type="button"
                  class="wish-handle wish-group-handle"
                  :aria-label="t('listEdit.moveSection', { title: block.section.title })"
                  aria-describedby="section-help"
                  aria-controls="section-menu"
                  aria-haspopup="menu"
                  :aria-expanded="sectionMenuOpen && menuSectionId === block.section.id ? 'true' : 'false'"
                  :style="menuSectionId === block.section.id ? 'anchor-name: --section-handle' : undefined"
                  @pointerdown="event => onSectionHandleDown(block.section!, event)"
                  @click="event => openSectionMenu(block.section!, event)"
                  @keydown="event => onSectionHandleKey(block.section!, event)"
                >
                  <AppIcon name="grip" />
                </button>
              </template>
              <p v-if="block.section && editing && !block.wishes.length" class="wish-group-empty">{{ t('listEdit.sectionEmpty') }}</p>
              <ul
                v-else-if="(block.wishes.length || (canManage && !editing)) && !(list.old && gone)"
                class="wish-list"
                :class="{ editing, manageable: canManage }"
              >
                <WishRow
                  v-for="wish in block.wishes"
                  :key="changes.keyOf(wish.id)"
                  :ref="row => rowRef(wish.id, row)"
                  :class="{ 'unpriced-first': block.unpricedFrom === wish.id }"
                  :data-divider="block.unpricedFrom === wish.id ? t('budget.unpriced') : undefined"
                  :data-order-key="`wish-${wish.id}`"
                  :wish="wish"
                  :token="list.token"
                  :owners="list.owners"
                  :viewer-owns-list="list.viewerOwnsList"
                  :open="open.has(wish.id)"
                  :refresh="refreshList"
                  :edit-mode="editing"
                  :bare="list.old"
                  :filed="block.section?.id === GOT_SECTION"
                  @toggle="toggle(wish.id)"
                  @changed="onWishChanged(wish)"
                  @ticked="reason => onTickChanged(wish, reason)"
                  @added="landed => onAdded(wish, landed)"
                  @removed="onAddRemoved(wish)"
                  @share="openShare([wish.id])"
                  @link="openLink([wish])"
                  @delete="clear => deleteWish(wish, clear)"
                >
                  <template #message>
                    <!-- Always there in an open row, so the words are announced when they appear. -->
                    <p class="wish-message" role="status">
                      <template v-if="rowMessage?.wishId === wish.id">
                        <i18n-t v-if="rowMessage.list" keypath="add.done" scope="global">
                          <template #title>{{ rowMessage.title }}</template>
                          <template #list>
                            <NuxtLink :to="localePath(`/l/${rowMessage.list.token}`)">{{ rowMessage.list.title }}</NuxtLink>
                          </template>
                        </i18n-t>
                        <template v-else>{{ t('add.removed') }}</template>
                      </template>
                    </p>
                  </template>
                  <template v-if="editing" #end>
                    <button
                      type="button"
                      class="wish-handle"
                      :aria-label="t('listEdit.move', { title: wish.title })"
                      aria-describedby="order-help"
                      aria-controls="move-menu"
                      :aria-expanded="moveMenuOpen && movingId === wish.id ? 'true' : 'false'"
                      :style="movingId === wish.id ? 'anchor-name: --move-handle' : undefined"
                      @pointerdown="event => onHandleDown(wish.id, event)"
                      @click="event => onHandleClick(wish.id, event)"
                      @keydown="event => onHandleKey(wish, event)"
                    >
                      <AppIcon name="grip" />
                    </button>
                  </template>
                  <template v-if="editing" #tick>
                    <div class="wish-tick joint-pick">
                      <span class="tick-box">
                        <input
                          :id="`pick-${wish.id}`"
                          type="checkbox"
                          :checked="selected.has(wish.id)"
                          @change="event => edit.toggle(wish.id, (event.target as HTMLInputElement).checked)"
                        >
                      </span>
                    </div>
                  </template>
                </WishRow>
                <GotRow v-for="one in block.got" :key="one.gift.id" :got="one" :refresh="refreshList" />
                <li v-if="canManage && !editing && block.section?.id !== GOT_SECTION" class="wish-add">
                  <QuickAdd
                    :label="t('list.add')"
                    :field-label="t('list.newWish')"
                    :described-by="block.section ? `section-${block.section.id}-title` : undefined"
                    :send="title => addWish(title, block.section)"
                    :drafts="changes.drafts"
                    :place="addPlace(block.section)"
                  />
                  <button v-if="block === importBlock" type="button" class="wish-add-import" :aria-label="t('import.open')" @click="importDialog?.open()"><AppIcon name="import" />{{ t('import.openShort') }}</button>
                </li>
              </ul>
            </WishGroup>
          </div>
          <!-- Always there, so the words are announced when the sheet has closed. -->
          <p v-if="canManage" class="visually-hidden" role="status">{{ importStatus }}</p>
          <div v-if="editing" class="quick-add group-add">
            <button ref="addSectionButton" type="button" class="quick-add-start" @click="addSection">
              <span class="quick-add-plus"><AppIcon name="plus" /></span>
              <span class="quick-add-label">{{ t('list.addSection') }}</span>
            </button>
            <p v-if="sectionError" class="quick-add-error" role="alert">{{ sectionError }}</p>
          </div>
          <div v-if="editing" ref="listActions" class="list-actions">
            <p v-if="listError" class="form-message" role="alert">{{ listError }}</p>
            <!-- Always there, so the words are announced; the button that went shows the rest. -->
            <artui-button v-for="owner in removable" :key="owner.id">
              <button data-variant="quiet" data-size="s" type="button" :aria-disabled="deleting || undefined" @click="askToRemove(owner)">{{ t('list.removeOwner', { name: owner.name }) }}</button>
            </artui-button>
            <artui-button>
              <button data-variant="quiet" data-size="s" type="button" @click="openListShare('invite', $event)">{{ t('share.inviteTitle') }}</button>
            </artui-button>
            <artui-button>
              <button data-variant="quiet" data-size="s" type="button" :aria-disabled="relinking || undefined" @click="askForNewLink">{{ t('list.newLink') }}</button>
            </artui-button>
            <artui-button :class="{ danger: !shared }">
              <button data-variant="quiet" data-size="s" type="button" :aria-disabled="deleting || undefined" @click="askToDeleteOrLeave">{{ shared ? t('list.leave') : t('list.delete') }}</button>
            </artui-button>
          </div>
        </div>
      </div>
    </section>

    <ListIdeas v-if="ideas" :token="list.token" :ideas="ideas" :refresh="refresh" />

    <ListMessages v-if="showMessages" :data-paint="ideas ? 3 : 2" :token="list.token" :threads="threads" :owners="list.owners" :owns="list.viewerOwnsList" @changed="refreshList" />

    <TickWarning v-if="hasOwnWishes" ref="warning" />
    <PictureViewer ref="pictureViewer" />

    <div
      ref="ownerCard"
      class="menu anchored owner-card"
      popover
      role="dialog"
      :aria-label="cardOwner?.name"
      style="position-anchor: --owner-name"
    >
      <template v-if="cardOwner">
        <div class="owner-card-who">
          <PersonPicture :person="{ id: cardOwner.id, picture: null }" />
          <strong>{{ cardOwner.name }}</strong>
        </div>
        <artui-button v-if="befriendState(cardOwner) === 'none'">
          <button data-size="s" type="button" :aria-disabled="befriending || undefined" @click="befriend(cardOwner)">{{ t('list.befriendDo') }}</button>
        </artui-button>
        <p v-else ref="cardState" class="owner-card-state" tabindex="-1">
          <AppIcon name="check" />{{ befriendState(cardOwner) === 'asked' ? t('list.befriendAsked', { name: cardOwner.name }) : t('list.befriendFriends', { name: cardOwner.name }) }}
        </p>
        <p v-if="bandError" class="form-message" role="alert">{{ bandError }}</p>
      </template>
    </div>

    <div
      v-if="canManage"
      id="move-menu"
      ref="moveMenu"
      class="menu anchored end"
      popover
      role="group"
      :aria-label="movingWish ? t('listEdit.move', { title: movingWish.title }) : undefined"
      style="position-anchor: --move-handle"
      @toggle="onMoveMenuToggle"
    >
      <button
        v-for="step in STEPS"
        :key="step"
        type="button"
        :aria-disabled="movingId === null || edit.busy.value || wishStep(order, movingId, step) === null || undefined"
        @click="event => chooseMove(step, event)"
      >
        {{ t(`listEdit.${MOVES[step]}`) }}
      </button>
    </div>

    <SectionMenu
      v-if="canManage"
      ref="sectionMenu"
      :section="menuSection"
      :steps="menuSteps"
      :folded="!!menuSection && isFoldedForAll(menuSection)"
      @step="chooseSectionStep"
      @fold="toggleFoldedForAll"
      @delete="deleteSection"
      @toggle="open => (sectionMenuOpen = open)"
    />
    <SectionChoiceDialog v-if="canManage" ref="sectionChoice" />
    <SectionDeleteDialog v-if="canManage" ref="sectionDelete" />

    <ListShare v-if="!list.deleted && !list.old" ref="shareSheet" :token="list.token" :title="list.title" :text="shareText" :owner="canManage" @refused="sentence => (bandError = sentence)" />

    <ImportDialog v-if="canManage" ref="importDialog" :token="list.token" :wishes="list.wishes" @added="onImported" />

    <ShareWishesDialog v-if="canManage" ref="shareDialog" :token="list.token" :wish-ids="shareIds" @placed="onPlaced" @close="onShareClose" @failed="refreshList" @refused="sentence => (bandError = sentence)" />

    <dialog v-if="canManage && shared" ref="leaveDialog" class="dialog" aria-labelledby="list-leave-title" aria-describedby="list-leave-text" @close="onLeaveDialogClose">
      <h2 id="list-leave-title">{{ t('list.leaveTitle', { title: list.title }) }}</h2>
      <p id="list-leave-text">{{ t('list.leaveBody', { names: otherOwners }) }}</p>
      <form method="dialog" class="actions">
        <artui-button>
          <button data-variant="secondary" type="submit" value="cancel" autofocus>{{ t('list.deleteCancel') }}</button>
        </artui-button>
        <artui-button>
          <button type="submit" value="leave">{{ t('list.leaveConfirm') }}</button>
        </artui-button>
      </form>
      <DialogClose />
    </dialog>

    <dialog v-if="canManage && shared" ref="removeOwnerDialog" class="dialog" aria-labelledby="remove-owner-title" aria-describedby="remove-owner-text" @close="onRemoveOwnerClose">
      <h2 id="remove-owner-title">{{ t('list.removeOwnerTitle', { name: leaving?.name ?? '' }) }}</h2>
      <p id="remove-owner-text">{{ t('list.removeOwnerBody', { name: leaving?.name ?? '' }) }}</p>
      <form method="dialog" class="actions">
        <artui-button>
          <button data-variant="secondary" type="submit" value="cancel" autofocus>{{ t('list.deleteCancel') }}</button>
        </artui-button>
        <artui-button class="danger">
          <button type="submit" value="remove">{{ t('list.removeOwnerConfirm') }}</button>
        </artui-button>
      </form>
      <DialogClose />
    </dialog>

    <dialog v-if="canManage" ref="editDeleteDialog" class="dialog" aria-labelledby="edit-delete-title" aria-describedby="edit-delete-text" @close="onEditDeleteClose">
      <h2 id="edit-delete-title">{{ t('listEdit.deleteTitle', { n: selected.size }, selected.size) }}</h2>
      <p id="edit-delete-text">
        {{ t('listEdit.deleteBody') }}
        <template v-if="chosenElsewhere">{{ t('listEdit.deleteBodyElsewhere') }}</template>
      </p>
      <KeptForBuyers v-model="clearForBuyers" :several="selected.size > 1" />
      <form method="dialog" class="actions">
        <artui-button>
          <button data-variant="secondary" type="submit" value="cancel" autofocus>{{ t('listEdit.deleteCancel') }}</button>
        </artui-button>
        <artui-button class="danger">
          <button type="submit" value="delete">{{ t('listEdit.deleteConfirm', { n: selected.size }, selected.size) }}</button>
        </artui-button>
      </form>
      <DialogClose />
    </dialog>

    <dialog v-if="canManage" ref="newLinkDialog" class="dialog" aria-labelledby="list-new-link-title" aria-describedby="list-new-link-text" @close="onNewLinkClose">
      <h2 id="list-new-link-title">{{ t('list.newLinkTitle', { title: list.title }) }}</h2>
      <p id="list-new-link-text">
        {{ t('list.newLinkBody') }}
        <template v-if="shared">{{ t('list.newLinkBodyShared', { names: otherOwners }, list.owners.length - 1) }}</template>
        <template v-if="shownFriends">{{ ' ' + t('list.newLinkBodyFriends', { n: shownFriends }, shownFriends) }}</template>
        {{ ' ' + t('list.newLinkBodyInvite') }}
      </p>
      <form method="dialog" class="actions">
        <artui-button>
          <button data-variant="secondary" type="submit" value="cancel" autofocus>{{ t('list.deleteCancel') }}</button>
        </artui-button>
        <artui-button>
          <button type="submit" value="relink">{{ t('list.newLinkConfirm') }}</button>
        </artui-button>
      </form>
      <DialogClose />
    </dialog>

    <dialog v-if="canManage && !shared" ref="deleteDialog" class="dialog" aria-labelledby="list-delete-title" aria-describedby="list-delete-text" @close="onDeleteDialogClose">
      <h2 id="list-delete-title">{{ t('list.deleteTitle', { title: list.title }) }}</h2>
      <p id="list-delete-text">{{ t('list.deleteBody') }}</p>
      <KeptForBuyers v-model="clearForBuyers" several />
      <form method="dialog" class="actions">
        <artui-button>
          <button data-variant="secondary" type="submit" value="cancel" autofocus>{{ t('list.deleteCancel') }}</button>
        </artui-button>
        <artui-button class="danger">
          <button type="submit" value="delete">{{ t('list.deleteConfirm') }}</button>
        </artui-button>
      </form>
      <DialogClose />
    </dialog>
  </div>
</template>

<script setup lang="ts">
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
// What the viewer changes shows at the press; `list` is the list with those changes laid over
// it, and the page shows that. Changes to the groups go in line with the order's saves.
const changes = useListChanges({ served, servedAt, token: () => token.value, refresh, inOrder: work => edit.queue(work), orderSaved: () => edit.orderSaved() })
provideListChanges(changes)
const list = changes.list
// An owner at an address the list had before a new link: on to where it is now. Also when the
// list moved while this page was open (another tab, or the other owner): the next time the page
// asks for the list it follows, or it would go on copying a link that no longer works.
if (movedTo.value) await navigateTo(localePath(`/l/${movedTo.value}`), { replace: true })
watch(movedTo, to => to && navigateTo(localePath(`/l/${to}`), { replace: true }))

// A feed reader that is given the list's address finds the feed from here. An address that opens
// no list for a visitor has no feed (server/utils/feeds.ts).
useHead({
  title: () => list.value.title,
  link: () => list.value.deleted || list.value.old
    ? []
    : [{ rel: 'alternate', type: 'application/rss+xml', title: list.value.title, href: `${localePath(`/l/${list.value.token}`)}/feed.xml` }],
})

const names = useNames()
// Empty for a list whose owners' accounts are gone: the page then names nobody.
const owners = computed(() => names(list.value.owners))
const wishes = computed(() => removedLast(list.value.wishes))

// Every price on the page is in the viewer's own currency (usePrices); the rates for that come
// with the page when a wish is priced in another.
const currency = useCurrency()
const rates = await usePageRates(() => list.value.wishes)

// A budget, on a list that isn't the viewer's own and has a price on it: what they can spend, in
// their currency. With one, each group shows the wishes that cost no more first, then the ones
// without a price to compare, and leaves out the rest (shared/utils/budget.ts). It is in the
// address, so it is there again after a reload and the server lays the list out the same way; an
// owner who opens such an address sees the whole list.
const budgetText = ref(typeof route.query.budget === 'string' ? route.query.budget : '')
const canBudget = computed(() => !list.value.viewerOwnsList && !list.value.old && !list.value.deleted && !gone.value
  && list.value.wishes.some(wish => wish.price))
const budget = computed(() => {
  const cents = canBudget.value && budgetText.value.trim() ? priceCents(budgetText.value, currency.value) : null
  return cents === null ? null : { cents, currency: currency.value }
})
const budgetInvalid = computed(() => canBudget.value && budgetText.value.trim() !== '' && budget.value === null)
// The field is put away until someone asks for it, and open from the start when the address
// brings a budget. Its close button takes the budget off and puts the field away again.
const budgetOpen = ref(budgetText.value.trim() !== '')
const budgetButton = useTemplateRef<HTMLButtonElement>('budgetButton')
const budgetField = useTemplateRef<HTMLInputElement>('budgetField')
async function openBudget() {
  budgetOpen.value = true
  await nextTick()
  budgetField.value?.focus()
}
async function closeBudget() {
  // Asked before the field and its button go: whether the keyboard put the budget away.
  const byKeyboard = keyboardFocus()
  budgetText.value = ''
  budgetOpen.value = false
  await nextTick()
  handFocus(budgetButton.value, byKeyboard)
}
// An address that names a wish (`#wish-12`) is written past the router: it scrolls to that wish
// at every change of an address that names one, and the field would leave the screen at each key.
watch(budgetText, (text) => {
  const to = router.resolve({ query: { ...route.query, budget: text.trim() || undefined }, hash: location.hash })
  if (location.hash) history.replaceState(history.state, '', to.href)
  else router.replace(to)
})
// What a chat app shows with the link: whose list it is and how many wishes are on it, as the
// page shows them to anyone who has the link. No wish is named: the preview stays in the chat
// when the list changes or gets a new link. A list named after its owners ("Verjaardag Art")
// doesn't say "van Art" again.
usePreview(() => {
  const { title, owners: whose } = list.value
  const n = list.value.wishes.filter(wish => !(wish.role === 'buyer' && wish.removed)).length
  return {
    title: whose.length && !namesAll(title, whose) ? t('preview.list', { title, names: owners.value }) : title,
    description: t('preview.listLead', { n }, n),
  }
})
const canManage = computed(() => list.value.viewerOwnsList && !list.value.deleted)
// Writing to the owners, in a band under the wishes (ListMessages.vue): for everyone who opened
// a list that has owners to read it, and for an owner once someone wrote. Not at an address the
// list no longer has, and not on a deleted list, which its owners can't open.
// An owner's band stays while the list the server sent has a conversation, so deleting the last
// one keeps its words and a refusal's reason there until the list without it comes in; then the
// focus, if it was in the band, goes to the heading above the wishes.
const threads = computed(() => list.value.threads ?? [])
const showMessages = computed(() => !list.value.old && !list.value.deleted && !gone.value
  && list.value.owners.length > 0 && (!list.value.viewerOwnsList || threads.value.length > 0 || (served.value.threads?.length ?? 0) > 0))
watch(showMessages, async (on) => {
  if (on) return
  await nextTick()
  if (!document.activeElement || document.activeElement === document.body) wishesTitle.value?.focus()
})
// Whose name the viewer drew in a Secret Santa, when that is an owner of this list: what they
// tick here is given without their name, and the page says so before they do.
const drew = computed(() => names(list.value.drewOwners ?? []))
const { secretList } = useBuyAnonymously()
watchEffect(() => (secretList.value = drew.value !== ''))
// The words that go along with the link in the share sheet: "my" list from its owner, "our"
// from one of several, and from someone passing it on the list with whose it is, so whoever
// gets the message knows that too. A list nobody owns any more is just "the" list.
const shareText = computed(() => {
  const whose = list.value.viewerOwnsList ? (list.value.owners.length > 1 ? 'Joint' : 'Own') : list.value.owners.length ? 'Other' : 'Nobody'
  return t(`share.text${whose}`, { title: list.value.title, names: names(list.value.owners) })
})

const open = reactive(new Set<number>())
async function toggle(id: number) {
  if (open.has(id)) open.delete(id)
  else open.add(id)
  if (rowMessage.value?.wishId === id) rowMessage.value = null
  // A card that costs more than the budget was only there while it was open: folded, its row
  // goes, and the button that was pressed with it. The focus then goes to the wishes' heading.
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

// One warning dialog for every row an owner can tick.
const warning = useTemplateRef<{ ask: AskTickWarning }>('warning')
provideTickWarning(title => warning.value?.ask(title) ?? Promise.resolve(false))

// One viewer for every wish's picture: an opened card shows its picture large in it.
const pictureViewer = useTemplateRef<{ open: ViewPicture }>('pictureViewer')
providePictureViewer((picture, from) => pictureViewer.value?.open(picture, from))
const hasOwnWishes = computed(() => list.value.wishes.some(wish => wish.role === 'owner'))

// A tick on a wish that was deleted meanwhile refreshes the list, and the row usually goes
// with it, taking its message along. Then the message is said here instead.
const goneNotice = ref('')
async function onTickChanged(wish: WishView, reason?: 'gone') {
  goneNotice.value = ''
  await refresh()
  // The list follows the fetched data through a watcher, which runs after this resolves.
  await nextTick()
  if (list.value.wishes.some(other => other.id === wish.id)) return
  if (reason === 'gone') goneNotice.value = t('tick.goneFromList', { title: wish.title })
  // The row went, and the control that was pressed with it: taking back the last purchase on
  // a wish that left the list does that too.
  keepFocus(wish.id)
}

// After an owner's edit saved: the row stays as it is, and so does the focus. The list follows
// the fetched data through a watcher, which runs after the refresh resolves.
async function refreshList() {
  await refresh()
  await nextTick()
}

// A change can take the focused control away with it: unlinking removes the person's line, and
// putting a wish on your own list can turn its card into an owner's. Then the focus goes to the
// row's own button (the one that folds an open card) while the row is still there, else to the
// list's heading rather than the start of the page. A row in a folded group gets its group opened.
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

// "Op mijn lijst zetten" worked or found the wish gone. The row says so at the top of its
// card; a linked wish is an owner's card after the refresh, with the line still above it.
// When the row went with the refresh, the list says it instead.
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

// "Verwijderen" in an owner's card takes the wish off the list at the press, and its row with
// the focus in it. The list says which one went, and the focus goes to the heading above the
// wishes. A refusal brings the row back where it was, opened, with the reason in its card.
async function deleteWish(wish: WishView, clearForBuyers: boolean) {
  open.delete(wish.id)
  rowMessage.value = null
  changes.cardErrors.delete(wish.id)
  goneNotice.value = t('wish.deleted', { title: wish.title })
  const failed = changes.removeWish(wish.id, clearForBuyers)
  await nextTick()
  wishesTitle.value?.focus()
  const failure = await failed
  if (failure === null) return
  if (goneNotice.value === t('wish.deleted', { title: wish.title })) goneNotice.value = ''
  changes.cardErrors.set(wish.id, parse(failure).message)
  open.add(wish.id)
  // Back to the row that came back, with its reason, if the focus is still where the delete put it.
  if (document.activeElement !== wishesTitle.value) return
  await nextTick()
  await folds.reveal(wish.id)
  document.querySelector<HTMLElement>(`#wish-${wish.id} :is(.wish-toggle, .wish-fold)`)?.focus()
}

// Renaming: the title in the head band is the control. Activated, it turns into a field in
// the title's own type; leaving it or Enter saves, Escape puts the name back. The address stays.
const renaming = ref(false)
const renameField = useTemplateRef<{ focus: (select?: boolean) => void }>('renameField')
const renameButton = useTemplateRef<HTMLButtonElement>('renameButton')

async function startRenaming() {
  renameFailure.value = null
  renaming.value = true
  await nextTick()
  renameField.value?.focus(true)
}

// The new name shows at the press, in the heading and everywhere else, and the field turns back
// into the title. A refusal puts the old name back and opens the field again, with what was
// typed and why it wasn't saved; the focus goes into it only from the title that took its place.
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

// The note on the list, above its wishes: an owner edits it where it stands, like a wish's
// description, and it saves by itself. Emptied, it is gone for everyone.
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
  // After leaving the field by clicking elsewhere, the focus is where that click put it.
  if (how === 'blur') return
  await nextTick()
  renameButton.value?.focus()
}

// A list with more than one owner can't be deleted: each owner leaves, and the last one
// deletes it. The edit bar offers the one that applies, away from the buttons people press
// every day. Either asks first, and afterwards the owner goes home, where the list is gone.
const shared = computed(() => list.value.owners.length > 1)
const { user } = useUserSession()
// The other owners, for "it stays with …": the viewer's own name taken out once, since two
// owners can have the same name.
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
// Off every time a delete is asked about: skipping the wait is a choice made per delete.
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

// At the yes the person goes home, where the list is gone from their lists already (useLeaving).
// The request follows once what this page was still sending is done: a co-owner removed a moment
// ago may still be on the server's list, which would then refuse to delete a list it thinks is
// shared, and a move or a tick would go to a list that is gone. A refusal shows the list on the
// home page again, with a sentence that names it and says why.
const goAway = useLeaving()

function deleteOrLeave(how: 'delete' | 'leave') {
  deleting.value = true
  listError.value = ''
  const at = token.value
  const clear = clearForBuyers.value
  void goAway.leave(`list:${at}`, { title: list.value.title, how }, localePath('/'), () => changes.settled(), () => how === 'delete'
    ? $fetch(`/api/lists/${at}`, { method: 'DELETE', body: { clearForBuyers: clear } })
    : $fetch(`/api/lists/${at}/leave`, { method: 'POST' }))
}

function onDeleteDialogClose() {
  if (answer(deleteDialog.value) === 'delete' && !deleting.value) deleteOrLeave('delete')
}

function onLeaveDialogClose() {
  if (answer(leaveDialog.value) === 'leave' && !deleting.value) deleteOrLeave('leave')
}

// Removing a co-owner, in edit mode beside leaving: one quiet button per person who joined the
// list after you, which asks first. The person goes at the yes, and what happened is said then,
// in a line that is always there, since the button that was pressed goes with the person. A
// refusal brings them back and says why above the buttons.
type CoOwner = NonNullable<typeof list.value.coOwners>[number]
const removable = computed(() => (list.value.coOwners ?? []).filter(owner => owner.canRemove))
const removeOwnerDialog = useTemplateRef<HTMLDialogElement>('removeOwnerDialog')
const listActions = useTemplateRef<HTMLElement>('listActions')
const leaving = ref<CoOwner | null>(null)
const ownerStatus = ref('')

async function askToRemove(owner: CoOwner) {
  if (deleting.value) return
  leaving.value = owner
  // The dialog names the person, so it shows once that name is in it.
  await nextTick()
  removeOwnerDialog.value?.showModal()
}

async function onRemoveOwnerClose() {
  const owner = leaving.value
  if (answer(removeOwnerDialog.value) !== 'remove' || !owner || deleting.value) return
  listError.value = ''
  const done = t('list.removeOwnerDone', { name: owner.name })
  ownerStatus.value = done
  const failed = changes.removeOwner(owner.id)
  // The button that was pressed went with the person. The focus goes to what stands there now:
  // the next co-owner's button, or "Nieuwe link".
  await nextTick()
  listActions.value?.querySelector('button')?.focus()
  const failure = await failed
  if (failure === null) return
  if (ownerStatus.value === done) ownerStatus.value = ''
  listError.value = parse(failure).message
}

// Someone who opened a list may ask its owners to be friends, one button per owner. That is how
// people find each other here: there is no search, and the request names the list it came from.
// It is asked from the owner's name, in the line under the title ("van Art en Lotte"): a name
// that can be asked is a button, and pressing it opens a small card with that one thing to do.
// So the title band needs no button per owner. The card says what became of it; the server
// says the same after a reload, also for a request that was declined, which its sender must
// not be able to tell.
type Befriendable = NonNullable<typeof list.value.ownersToBefriend>[number]
const asked = reactive(new Map<number, 'asked' | 'friends'>())
const befriendState = (owner: Befriendable) => asked.get(owner.id) ?? owner.state
const befriending = ref(false)

// The names as the page writes them ("Art, Lotte en Moeke"), cut into names and what stands
// between them, each name with the owner behind it. The owners to befriend are in the order
// of the names; there are none for someone logged out, an owner, or a list that is deleted.
// A friend's name is just a name: there is nothing to ask.
const ownerParts = computed(() => {
  const askable = list.value.old ? [] : list.value.ownersToBefriend ?? []
  let nth = 0
  return new Intl.ListFormat(locale.value, { type: 'conjunction' }).formatToParts(list.value.owners).map((part) => {
    const owner = part.type === 'element' ? askable[nth++] : undefined
    return { text: part.value, owner: owner && (befriendState(owner) !== 'friends' || asked.has(owner.id)) ? owner : null }
  })
})
// "van {names}", around the names.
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
  // The name gets the anchor's name first, so the card opens under it.
  await nextTick()
  card.showPopover({ source: name })
  // A keyboard goes into the card; a pointer stays where it is.
  if (byKeyboard) card.querySelector<HTMLElement>('button, [tabindex]')?.focus()
}

// The card says "asked" at the press; the server's answer may make it "friends" (they had asked
// too). The button is gone then, and the line that took its place gets the focus and is read
// out. A refusal brings the button back with the reason under it, and the focus on it.
async function befriend(owner: Befriendable) {
  if (befriending.value) return
  befriending.value = true
  bandError.value = ''
  asked.set(owner.id, 'asked')
  await nextTick()
  cardState.value?.focus()
  try {
    // Counted as on its way (`settled`), so a new link waits for it.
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

// "Delen" in the title band, and "Mede-eigenaar uitnodigen" in edit mode: one sheet, opened to
// share the list or to invite someone to co-own it (ListShare.vue). It gives the focus back to
// the button that opened it.
const shareSheet = useTemplateRef<{ open: (how: 'share' | 'invite', from?: HTMLElement | null) => void }>('shareSheet')
// A share refused earlier is said in the band until the next share is asked for.
function openListShare(how: 'share' | 'invite', event: Event) {
  bandError.value = ''
  shareSheet.value?.open(how, event.currentTarget as HTMLElement)
}

// "Nieuwe link", in edit mode: the list gets another address and the one it had stops opening it.
// It asks first. Afterwards the page goes on at the new address, where it says so once: the
// page there is a new one, so what to say travels in a state that page clears when it goes.
const newLinkDialog = useTemplateRef<HTMLDialogElement>('newLinkDialog')
const relinking = ref(false)
const relinkedTo = useState<string | null>('list-relinked-to', () => null)
const justRelinked = relinkedTo.value === token.value
const relinkedLine = useTemplateRef<HTMLElement>('relinkedLine')
if (justRelinked) {
  // Read out where the focus lands: the button that asked for it went with the old page.
  onMounted(() => relinkedLine.value?.focus())
  onBeforeUnmount(() => (relinkedTo.value = null))
}

// How many of the owner's friends find the list now: they follow it to the new address.
const shownFriends = ref(0)

async function askForNewLink() {
  if (relinking.value) return
  try {
    const answered = await $fetch<{ friends: { shown: boolean }[] }>(`/api/lists/${token.value}/friends`)
    shownFriends.value = answered.friends.filter(friend => friend.shown).length
  }
  catch {
    // The question can do without that sentence.
    shownFriends.value = 0
  }
  newLinkDialog.value?.showModal()
}

async function onNewLinkClose() {
  if (answer(newLinkDialog.value) !== 'relink' || relinking.value) return
  relinking.value = true
  listError.value = ''
  try {
    // A change still on its way goes to the address it was made at, before that one stops.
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

// What went wrong with a button in the title band.
const bandError = ref('')

// Edit mode, for an owner: choose wishes to delete or share, move them, and delete or leave the
// list itself. The Edit button in the title band starts it with nothing chosen; holding a row
// starts it with that wish chosen. The ticks turn into boxes and the bar above the list acts on
// what is chosen. Done or Escape ends it. A list without wishes has the bar alone. Deleting several
// wishes at once is done here; an open wish has a delete button of its own, which asks first.
const rows = new Map<number, RowControl>()
function rowRef(id: number, row: unknown) {
  if (row) rows.set(id, row as RowControl)
  else rows.delete(id)
}
const edit = useListEdit({ token: () => token.value, wishes: () => wishes.value, sections: () => list.value.sections, refresh, open, rows, removeWishes: changes.removeWishes, real: changes.current })
const { editing, selected } = edit
// A wish or a group added at the press got its real id, or was refused: the order being edited
// and the chosen wishes follow it, and so does the menu that hangs from it.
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

// The bar sticks under the header while the list scrolls. The page is told how tall it is
// (app.css adds it to the scroll padding), so a row that gets the focus scrolls to under the
// bar and not to behind it.
const editBar = useTemplateRef<HTMLElement>('editBar')
useEditBarHeight(editBar)

/** Starts edit mode; the focus goes to the chosen wish's box, else to the bar. */
async function startEditing(wishId?: number) {
  if (!(await edit.enter(wishId))) return false
  listError.value = ''
  await nextTick()
  const box = wishId === undefined ? null : document.getElementById(`pick-${wishId}`)
  ;(box ?? editCount.value)?.focus()
  return true
}

/**
 * Ends edit mode; the focus goes back to the Edit button. That button is in the title band,
 * which may be far above a long list: the page stays where it is rather than jumping there.
 */
async function stopEditing() {
  edit.leave()
  await nextTick()
  ;(editButton.value ?? wishesTitle.value)?.focus({ preventScroll: true })
}

function onEscape(event: KeyboardEvent) {
  // A dialog or the move menu that is open takes Escape for itself.
  if (event.key !== 'Escape' || !editing.value || document.querySelector('dialog[open], :popover-open')) return
  stopEditing()
}
onMounted(() => document.addEventListener('keydown', onEscape))
onBeforeUnmount(() => document.removeEventListener('keydown', onEscape))

// "Delen": the dialog asks how, and makes the link. The bar's button opens it for the chosen
// wishes; once a link was made that choice has served, so closing the dialog ends edit mode too.
// The button in an open wish's card opens it for that one wish, without edit mode. The browser
// gives the focus back to the button that opened it.
const shareDialog = useTemplateRef<{ open: () => Promise<void> }>('shareDialog')
const shareIds = ref<number[]>([])

async function openShare(wishIds: number[]) {
  bandError.value = ''
  // A wish that was just added is shared by the id the server gives it; one it refused is gone.
  shareIds.value = (await Promise.all(wishIds.map(id => changes.real(id)))).filter(id => id !== null)
  if (!shareIds.value.length) return
  // The dialog takes its wishes when it opens: let it have these first.
  await nextTick()
  await shareDialog.value?.open()
}

function share() {
  if (selected.size && !edit.busy.value) openShare(edit.chosen().map(wish => wish.id))
}

function onShareClose(made: boolean) {
  if (made && editing.value) stopEditing()
}

// Moving wishes in edit mode: drag the handle, or hold the row and drag (on a phone), or the
// arrow keys on the handle, or press the handle and choose where the wish goes. The last one
// needs neither a drag nor a keyboard. The order on screen is one sequence of wishes and group
// headings (shared/utils/list-layout.ts), so a wish moves into, out of and between groups the
// same way it moves within one. The list shows the move at once; the whole layout is saved.
const { order } = edit

// The wishes without a group, then each group with its own. While editing, and just after it
// while a move is still being saved, that is the order being edited, so a row doesn't jump back.
// Someone who can't manage the list gets no heading for a group that shows them no wish; an
// owner sees every group.
const blocks = computed(() => editing.value || edit.orderPending.value
  ? blocksInSequence(order.value, wishes.value, list.value.sections)
  : blocksOf(wishes.value, list.value.sections))
const shownBlocks = computed(() => blocks.value.filter(block => !block.section || canManage.value || block.wishes.length))
// The same blocks as a budget leaves them, and what the line under the field says of it. A card
// that is open stays, also when it costs more: a link to one wish opens it, and a card doesn't
// go while someone reads it. `blocks` itself stays whole, for the folds and for finding a wish.
const budgeted = computed(() => {
  const most = budget.value
  if (most === null) return null
  const kept = shownBlocks.value.map(block => ({ block, ...withinBudget(block.wishes, most, rates.value, id => open.has(id)) }))
  return {
    blocks: kept
      // Where a block's wishes without a price to compare start, when some that fit stand above them.
      .map(({ block, wishes: left, fits, unknown }) => ({ ...block, wishes: left, unpricedFrom: fits && unknown ? left[fits]!.id : null }))
      .filter(block => !block.section || block.wishes.length),
    fits: kept.reduce((sum, { fits }) => sum + fits, 0),
    total: kept.reduce((sum, { block }) => sum + block.wishes.length, 0),
  }
})
const pageBlocks = computed(() => budgeted.value?.blocks ?? shownBlocks.value.map(block => ({ ...block, unpricedFrom: null })))
const budgetStatus = computed(() => {
  const now = budgeted.value
  if (!now || budget.value === null) return ''
  const amount = formatPrice(budget.value, locale.value)
  return t('budget.fits', { n: now.fits, total: now.total, amount }, now.fits)
})
const folds = useSectionFolds({ blocks: () => blocks.value, editing: () => editing.value, keyOf: changes.keyOf })
const sectionsShown = computed(() => blocks.value.flatMap(block => block.section ?? []))

// Every block's rows and headings are in this one element: holding a row and dragging one find
// them there wherever they are.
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

// Pressing a handle opens a small menu under it: to the top or the bottom of the wish's own
// block, one up, one down. One up from the top of a group goes over its heading to the end of
// the block above; one down from the end of a block goes under the next heading.
// One menu serves every row; it hangs from the handle that opened it (Gesso's .menu.anchored).
// A pointer's press comes from the drag (onTap); Enter or Space on the handle is a click
// without a pointer.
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
  // The handle gets the anchor's name first, so the menu opens under it.
  await nextTick()
  const handle = handleOf(wishId)
  if (!handle) return
  menu.showPopover({ source: handle })
  // A keyboard goes into the menu; a pointer stays where it is.
  if (byKeyboard) menu.querySelector<HTMLElement>('button:not([aria-disabled="true"])')?.focus()
}

function onHandleClick(wishId: number, event: MouseEvent) {
  if (event.detail === 0) openMoveMenu(wishId, true)
}

function onMoveMenuToggle(event: Event) {
  moveMenuOpen.value = (event as ToggleEvent).newState === 'open'
}

/** Shows the new order, saves it, says where the wish is now, and keeps the focus on its handle. */
async function moveWishTo(wish: WishView, next: ListSequence, focusVisible = true) {
  edit.arrange(next)
  edit.saveOrder({ delay: 400 })
  announcePlace(wish)
  await nextTick()
  // Moving the row can take the focus off its handle: into another group it is a new row.
  const handle = handleOf(wish.id)
  handle?.closest('li')?.scrollIntoView({ block: 'nearest' })
  if (handle && document.activeElement !== handle) handle.focus({ preventScroll: true, focusVisible } as FocusOptions)
}

function chooseMove(step: Step, event: MouseEvent) {
  const wish = movingWish.value
  const next = wish ? wishStep(order.value, wish.id, step) : null
  if (!wish || !next || edit.busy.value) return
  // Back to the handle before the menu goes, so the focus is never inside something hidden;
  // without a ring after a pointer, which did not come from the keyboard.
  handleOf(wish.id)?.focus({ preventScroll: true, focusVisible: event.detail === 0 } as FocusOptions)
  moveMenu.value?.hidePopover()
  moveWishTo(wish, next, event.detail === 0)
}

// The menu belongs to edit mode, and to a wish that is still on the list.
watch([editing, movingWish], ([on, wish]) => {
  if ((!on || !wish) && moveMenu.value?.matches(':popover-open')) moveMenu.value.hidePopover()
})

// Holding a wish starts edit mode with it chosen, and keeps going as a drag if the finger moves.
const longPress = useLongPress(wishArea, {
  enabled: () => canManage.value,
  onPress: async (wishId, event) => {
    if (editing.value) {
      if (!edit.busy.value) drag.start(wishId, event)
      return
    }
    // Edit mode can wait for a save; a finger lifted meanwhile has nothing left to drag.
    // The bar that edit mode puts above the list pushes the rows down; the page scrolls along, so
    // the row stays under the finger that holds it.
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

/** Says where the wish is now: its place in its group and the group's name, or among the wishes without one. */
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
  // At the top or the bottom there is nowhere to go: nothing moves and nothing is sent.
  const next = wishStep(order.value, wish.id, step)
  if (next) await moveWishTo(wish, next)
}

// What the bar says it did with the ticked wishes or a group, under its buttons. The words are
// also said through the status line above, which is there before they change.
const barNote = ref('')
watch(editing, () => (barNote.value = ''))


// "In een groep zetten", for the ticked wishes: a dialog asks which group (SectionChoiceDialog),
// and they go to the end of it in the order they have on screen. The ticks stay.
//
// A new group shows at the press, at the bottom of the others, with the wishes in it, and the
// bar says so. The group's request and then the order's save go in the order's line, so the save
// goes out with the group's real id. A refusal takes the group away, says why in the bar, and the
// save leaves the group and its wishes out (realOrder), so they are back where they were once the
// list comes in.
type SectionChoice = { section: number | null } | { title: string }
const sectionChoice = useTemplateRef<{ ask: (sections: ListSection[], n: number) => Promise<SectionChoice | null> }>('sectionChoice')

async function putInNewSection(wishIds: number[], title: string) {
  const added = changes.addSection(title)
  const id = added.id
  const done = edit.reports(added.done)
  // The order being edited follows the list once nothing waits to be saved; else the group is
  // put at the end here.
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
  // What the bar said about an earlier change makes way for what it says about this one.
  barNote.value = ''
  edit.error.value = ''
  edit.orderError.value = ''
  if ('title' in chosen) return putInNewSection(currentIds(chosenIds, changes.current), chosen.title)
  // Busy from the new group to the last save, so nothing moves or starts in between.
  await edit.hold(async () => {
    // The wishes move in the server's order: every move still waiting is saved first and the
    // list refreshed, so `order` has a group that was just made and lacks one another owner
    // deleted. A move made meanwhile is saved too.
    await edit.orderSaved()
    await refreshList()
    if (edit.orderPending.value) await edit.orderSaved()
    // A group or a wish that was just added when it was chosen has its real id by now, or was
    // refused: a refused group is gone, a refused wish is left out.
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
    // A save that failed, this one or an earlier move's that ended while this waited, says so in
    // the bar already, and the list is back as it was: no note that it went well beside that.
    if (edit.orderError.value) return
    // Said only of what the refreshed list shows: the wishes still on it, each in that block.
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

// A note of what went well doesn't stay beside a message that something later went wrong.
watch([edit.error, edit.orderError], ([error, orderError]) => {
  if (error || orderError) barNote.value = ''
})

// A group's handle, in edit mode: dragging it moves the group with its wishes among the groups
// (useDragReorder), as do the arrow keys on it, and pressing it opens its menu (SectionMenu.vue),
// which moves it, says whether it opens folded for everyone, and deletes it.
const sectionMenu = useTemplateRef<{ open: (source: HTMLElement, byKeyboard: boolean) => void, hide: () => void, isOpen: () => boolean }>('sectionMenu')
const menuSectionId = ref<number | null>(null)
const sectionMenuOpen = ref(false)
const menuSection = computed(() => list.value.sections.find(section => section.id === menuSectionId.value) ?? null)
const sectionHandleOf = (sectionId: number) => document.querySelector<HTMLElement>(`[data-order-key="section-${sectionId}"] .wish-group-handle`)
const menuSteps = computed(() => Object.fromEntries(STEPS.map(step => [step, menuSectionId.value !== null && !edit.busy.value && sectionStep(order.value, menuSectionId.value, step) !== null])) as Record<Step, boolean>)
// "Dichtgevouwen tonen" shows what it was set to from the press (the list's changes).
const isFoldedForAll = (section: ListSection) => section.folded

// Pressing the handle of the open menu closes it before the click comes (a press outside a
// popover closes it): that click then leaves it closed rather than opening it again.
let pressedOpen: number | null = null
function onSectionHandleDown(section: ListSection, event: PointerEvent) {
  pressedOpen = sectionMenu.value?.isOpen() && menuSectionId.value === section.id ? section.id : null
  // The same press can become a drag of the group, once it moves; until then it is a click.
  if (!edit.busy.value) drag.startSection(section.id, event)
}

/** A group's drag picked it up: its menu goes, and the click that ends the drag opens none. */
function onSectionLift(sectionId: number) {
  pressedOpen = null
  sectionMenu.value?.hide()
  const section = list.value.sections.find(other => other.id === sectionId)
  if (section) say(() => t('listEdit.sectionPicked', { title: section.title }))
}

/**
 * A dragged group was let go at place `to` among the other groups, or put back (null). It moves
 * the way the menu moves it, and is saved in line with the other changes; dropped where it was,
 * nothing is sent. Either way the page says where it is now.
 */
function onSectionDrop(sectionId: number, to: number | null): boolean {
  const section = list.value.sections.find(other => other.id === sectionId)
  const next = to === null || edit.busy.value ? null : moveSection(order.value, sectionId, to)
  const handle = sectionHandleOf(sectionId)
  const focused = handle !== null && document.activeElement === handle
  if (next) {
    edit.arrange(next)
    edit.saveOrder()
    // Moving the group in the page takes the focus off its handle: it goes back there.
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

/** Says where the group is now among the groups. */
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
  // The handle gets the anchor's name first, so the menu opens under it.
  await nextTick()
  const handle = sectionHandleOf(section.id)
  if (handle) menu.open(handle, event.detail === 0)
}

/** Shows the group's new place, saves it, says where it is now, and keeps the focus on its handle. */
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
  // Back to the handle before the menu goes, as for a wish's menu.
  sectionHandleOf(section.id)?.focus({ preventScroll: true, focusVisible: event.detail === 0 } as FocusOptions)
  sectionMenu.value?.hide()
  moveSectionTo(section, next, event.detail === 0)
}

/** Switches whether the group opens folded for everyone; `close` takes the focus back to its handle. */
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

// "Groep verwijderen" asks first (SectionDeleteDialog). At the yes the group goes and its wishes
// show without a group, at the end of those. The focus goes to the handle of the group that
// took its place, else the one above, else the bar. A refusal brings the group back with its
// wishes, and says why in the bar; the focus stays where it is then. A group that is gone
// already counts as deleted (useListChanges).
// A group with wishes asks what happens to them: they stay without a group, or go with it, as a
// delete in edit mode takes them off (with the same choice for buyers). Either shows at the yes.
// A group that was just added is deleted once the server gave it its id (useListChanges).
const sectionDelete = useTemplateRef<{ ask: (title: string, wishes?: number, elsewhere?: boolean) => Promise<{ withWishes: boolean, clearForBuyers: boolean } | null> }>('sectionDelete')

async function deleteSection() {
  // Not refused while another change to the list is on its way: the delete goes in line after it.
  const section = menuSection.value
  if (!section) return
  // The dialog gives the focus back to what had it: the handle, not the menu that goes.
  sectionHandleOf(section.id)?.focus()
  sectionMenu.value?.hide()
  const inIt = blocks.value.find(block => block.section?.id === section.id)?.wishes ?? []
  const choice = await sectionDelete.value?.ask(section.title, inIt.length, inIt.some(wish => wish.role === 'owner' && wish.alsoElsewhere))
  if (!choice) return
  // Wishes that go with the group are no longer ticked; a refusal ticks them again.
  const unticked = choice.withWishes ? inIt.map(wish => wish.id).filter(id => selected.delete(id)) : []
  const keys = order.value.filter(key => key.startsWith('section-'))
  const at = keys.indexOf(`section-${section.id}`)
  const neighbour = keys[at + 1] ?? keys[at - 1]
  edit.error.value = ''
  const done = t(choice.withWishes ? 'listEdit.sectionDeletedWithWishes' : 'listEdit.sectionDeleted', { title: section.title })
  barNote.value = done
  say(() => barNote.value)
  // Moves wait for the answer (`edit.busy`): a move saved meanwhile would put the group's wishes
  // outside it on the server, and leave the group empty if the delete is then refused.
  const failed = edit.reports(edit.hold(() => changes.deleteSection(section.id, choice)))
  await nextTick()
  const next = neighbour ? sectionHandleOf(Number(neighbour.slice('section-'.length))) : null
  ;(next ?? editCount.value)?.focus()
  const failure = await failed
  if (failure === null) return
  if (barNote.value === done) barNote.value = ''
  edit.error.value = parse(failure).message
  if (!editing.value) return
  for (const id of unticked) {
    const now = changes.current(id)
    if (now !== null && wishes.value.some(wish => wish.id === now)) selected.add(now)
  }
}

// The menu belongs to edit mode, and to a group that is still on the list.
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
  // The rows go at the yes; a refusal brings them back, chosen, and says why in the bar.
  void edit.deleteSelected({ clearForBuyers: clearForBuyers.value })
  await nextTick()
  editCount.value?.focus()
}

// "Importeren uit een winkel": the sheet reads the links someone pastes and puts the chosen
// wishes on the list (ImportDialog.vue). Their pictures are fetched after that, some of them
// after the answer, so the list is asked for once more a little later.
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

// The + row under the wishes without a group, and one at the end of each group, which adds the
// wish straight into it. The row is there at Enter and the field is empty for the next one
// (QuickAdd); the requests go in the order's line, so they arrive in the order they were typed.
// A refusal takes the row away and gives the text back to the field it was typed in, with why.
// The text is kept by the list's changes, per group (`addPlace`), since the + row is gone in edit
// mode: it comes back when the row does, and until then the line above the list says it. A group
// folded meanwhile opens again, so its row shows what came back.
const addPlace = (section: ListSection | null) => `wishes:${section ? changes.keyOf(section.id) : ''}`

async function addWish(title: string, section: ListSection | null) {
  if (section) folds.unfold(section)
  const failure = await changes.addWish(title, section?.id ?? null).done
  if (failure === null) return
  changes.refused(addPlace(section), title, failure, 'title')
  const now = section && list.value.sections.find(other => changes.keyOf(other.id) === changes.keyOf(section.id))
  if (now) folds.unfold(now)
}

// What was refused while its field wasn't there: a note on a folded card, a wish typed just before
// edit mode started. Said here until the field is back and takes the text. A wish typed in a
// group that is gone meanwhile comes back in the + row under the wishes without a group. A note
// on a wish that is no longer on the page has no field to go back to: the line says what was
// written, until the page is left.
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

// "Groep toevoegen", beside the import: a group named "Nieuwe groep" at the bottom of the others,
// at the press, with the focus in its name's field and the name selected, to type the real one
// over it. A name typed before the server answers goes out once the group has its id. A refusal
// takes the group away and says why beside the button; the focus, if it went with the group, goes
// back to the button (to the heading above the wishes in edit mode, where the button is gone).
const sectionError = ref('')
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
      <!-- Whose list it is, for everyone but its owners. A name that can be asked to be friends
           is a button that opens a small card (see openOwnerCard). -->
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
          <!-- The page keeps its heading while the visible title is a field. -->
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
        <!-- A deleted list only opens for people who bought something on it: no one to share it with. -->
        <!-- A deleted list and an address a list no longer has can't be shared. -->
        <art-button v-if="!list.deleted && !list.old" variant="secondary">
          <button type="button" @click="openListShare('share', $event)"><AppIcon name="share" />{{ t('share.open') }}</button>
        </art-button>
        <template v-if="canManage">
          <!-- Gone while editing: the bar above the list has "Klaar", and takes over from here. -->
          <art-button v-if="!editing" variant="secondary">
            <button ref="editButton" type="button" @click="startEditing()"><AppIcon name="pencil" />{{ t('listEdit.start') }}</button>
          </art-button>
          <p v-if="bandError" class="form-message" role="alert">{{ bandError }}</p>
        </template>
      </template>
    </PageHead>

    <section class="band section" data-paint="1" aria-labelledby="wishes-title">
      <div class="inner">
        <div class="section-head">
          <h2 id="wishes-title" ref="wishesTitle" class="section-title" tabindex="-1">{{ t('list.wishes') }}</h2>
          <!-- The note on the list, under the title of its wishes, for everyone who opens it. An
               owner has a field there, also while the note is empty, and edits it where it stands. -->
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
          <!-- What the viewer can spend: one quiet button until they want it, then a short field
               with a button that takes the budget away again. How many wishes fit is said aloud
               as the amount is typed, in a line that is always there; the list itself shows it. -->
          <div v-if="canBudget" class="budget">
            <art-button v-if="!budgetOpen" variant="quiet" size="s">
              <button ref="budgetButton" type="button" @click="openBudget">{{ t('budget.open') }}</button>
            </art-button>
            <template v-else>
              <label for="budget" class="wish-label">{{ t('budget.label') }}</label>
              <div class="budget-line">
                <div class="budget-field">
                  <span class="budget-sign" aria-hidden="true">{{ currencySign(currency, locale) }}</span>
                  <input
                    id="budget"
                    ref="budgetField"
                    v-model="budgetText"
                    type="text"
                    inputmode="decimal"
                    autocomplete="off"
                    enterkeyhint="done"
                    maxlength="20"
                    :aria-invalid="budgetInvalid ? 'true' : undefined"
                    :aria-describedby="budgetInvalid ? 'budget-error' : undefined"
                    @keydown.escape="closeBudget"
                  >
                </div>
                <button type="button" class="icon-button" :aria-label="t('budget.clear')" @click="closeBudget">
                  <AppIcon name="close" />
                </button>
              </div>
            </template>
            <p v-if="budgetInvalid" id="budget-error" class="inline-field-error" role="alert">{{ t('fields.invalid_price') }}</p>
            <p class="visually-hidden" role="status">{{ budgetStatus }}</p>
          </div>
        </div>
        <div class="section-body">
          <p v-if="gone && !list.old" class="form-message" role="alert">
            {{ t('list.gone') }} <NuxtLink :to="localePath('/')">{{ t('error.home') }}</NuxtLink>
          </p>
          <p v-if="justRelinked" ref="relinkedLine" class="form-message" role="status" tabindex="-1">{{ t('list.newLinkDone') }}</p>
          <!-- What an old link still shows: the viewer's own ticks. When the last one is taken
               back the address answers nothing any more, and the page says why it is empty. -->
          <p v-if="list.old" class="form-message" role="status">{{ gone ? t('list.oldLinkDone') : t('list.oldLink') }}</p>
          <p v-else-if="list.deleted" class="form-message">
            {{ owners ? t('list.deleted', { names: owners, days: KEPT_FOR_BUYERS_DAYS }, list.owners.length) : t('list.deletedNobody', { days: KEPT_FOR_BUYERS_DAYS }) }}
          </p>
          <template v-else>
            <!-- Its only owner deleted their account: the list stays, and nobody manages it. -->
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
            <art-button size="s">
              <button type="button" @click="stopEditing">{{ t('listEdit.done') }}</button>
            </art-button>
            <div v-if="wishes.length" class="joint-bar-actions">
              <art-button variant="secondary" size="s">
                <button type="button" :aria-disabled="!selected.size || edit.busy.value || undefined" @click="askToDeleteChosen">{{ t('listEdit.delete') }}</button>
              </art-button>
              <art-button variant="secondary" size="s">
                <button type="button" :aria-disabled="!selected.size || edit.busy.value || undefined" @click="share">{{ t('joint.make') }}</button>
              </art-button>
              <art-button variant="secondary" size="s">
                <button type="button" :aria-disabled="!selected.size || edit.busy.value || undefined" @click="putInSection">{{ t('listEdit.putInSection') }}</button>
              </art-button>
            </div>
            <p v-if="barNote" class="joint-bar-note">{{ barNote }}</p>
            <p v-if="edit.error.value" class="form-message" role="alert">{{ edit.error.value }}</p>
            <p v-if="edit.orderError.value" class="form-message" role="alert">{{ edit.orderError.value }}</p>
          </div>
          <!-- What went wrong after "Klaar": a group, a fold or a delete refused once the bar was gone. -->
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
              :section="block.section"
              :count="block.wishes.length"
              :folded="!!block.section && folds.isFolded(block.section)"
              :token="list.token"
              :refresh="refreshList"
              :manage="canManage"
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
              <!-- A group without wishes has no list in edit mode, where its add row is gone: a
                   line says it is empty, and a row dragged onto it lands under its heading. -->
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
                  @toggle="toggle(wish.id)"
                  @changed="onWishChanged(wish)"
                  @ticked="reason => onTickChanged(wish, reason)"
                  @added="landed => onAdded(wish, landed)"
                  @removed="onAddRemoved(wish)"
                  @share="openShare([wish.id])"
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
                  <!-- In edit mode the tick makes way for the box that chooses the wish. -->
                  <template v-if="editing" #tick>
                    <!-- Named by the row itself, a <label> for it in edit mode (WishRow). -->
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
                <li v-if="canManage && !editing" class="wish-add">
                  <!-- Every group's row has the same words: its heading (WishGroup's title id)
                       says which group it adds to. -->
                  <QuickAdd
                    :label="t('list.add')"
                    :field-label="t('list.newWish')"
                    :described-by="block.section ? `section-${block.section.id}-title` : undefined"
                    :send="title => addWish(title, block.section)"
                    :drafts="changes.drafts"
                    :place="addPlace(block.section)"
                  />
                </li>
              </ul>
            </WishGroup>
          </div>
          <div v-if="canManage && !editing" class="wish-import">
            <art-button variant="quiet" size="s">
              <button type="button" @click="importDialog?.open()"><AppIcon name="import" />{{ t('import.open') }}</button>
            </art-button>
            <art-button variant="quiet" size="s">
              <button ref="addSectionButton" type="button" @click="addSection"><AppIcon name="plus" />{{ t('list.addSection') }}</button>
            </art-button>
            <p v-if="sectionError" class="form-message" role="alert">{{ sectionError }}</p>
            <!-- Always there, so the words are announced when the sheet has closed. -->
            <p class="visually-hidden" role="status">{{ importStatus }}</p>
          </div>
          <!-- About the whole list, not the chosen wishes: under the list, away from the bar's
               buttons, and it asks first. -->
          <div v-if="editing" ref="listActions" class="list-actions">
            <p v-if="listError" class="form-message" role="alert">{{ listError }}</p>
            <!-- Always there, so the words are announced; the button that went shows the rest. -->
            <p class="visually-hidden" role="status">{{ ownerStatus }}</p>
            <art-button v-for="owner in removable" :key="owner.id" variant="quiet" size="s">
              <button type="button" :aria-disabled="deleting || undefined" @click="askToRemove(owner)">{{ t('list.removeOwner', { name: owner.name }) }}</button>
            </art-button>
            <art-button variant="quiet" size="s">
              <button type="button" @click="openListShare('invite', $event)">{{ t('share.inviteTitle') }}</button>
            </art-button>
            <art-button variant="quiet" size="s">
              <button type="button" :aria-disabled="relinking || undefined" @click="askForNewLink">{{ t('list.newLink') }}</button>
            </art-button>
            <art-button variant="quiet" size="s" :class="{ danger: !shared }">
              <button type="button" :aria-disabled="deleting || undefined" @click="askToDeleteOrLeave">{{ shared ? t('list.leave') : t('list.delete') }}</button>
            </art-button>
          </div>
        </div>
      </div>
    </section>

    <ListMessages v-if="showMessages" :token="list.token" :threads="threads" :owners="list.owners" :owns="list.viewerOwnsList" @changed="refreshList" />

    <TickWarning v-if="hasOwnWishes" ref="warning" />
    <PictureViewer ref="pictureViewer" />

    <!-- One card serves every owner's name; it hangs from the name that opened it. -->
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
        <art-button v-if="befriendState(cardOwner) === 'none'" size="s">
          <button type="button" :aria-disabled="befriending || undefined" @click="befriend(cardOwner)">{{ t('list.befriendDo') }}</button>
        </art-button>
        <p v-else ref="cardState" class="owner-card-state" tabindex="-1">
          <AppIcon name="check" />{{ befriendState(cardOwner) === 'asked' ? t('list.befriendAsked', { name: cardOwner.name }) : t('list.befriendFriends', { name: cardOwner.name }) }}
        </p>
        <p v-if="bandError" class="form-message" role="alert">{{ bandError }}</p>
      </template>
    </div>

    <!-- The choices a handle opens. A group of buttons, not a menu in ARIA's sense: Tab walks
         them like any buttons, and Escape or a press beside it closes it. -->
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

    <ShareWishesDialog v-if="canManage" ref="shareDialog" :token="list.token" :wish-ids="shareIds" @close="onShareClose" @failed="refreshList" @refused="sentence => (bandError = sentence)" />

    <dialog v-if="canManage && shared" ref="leaveDialog" class="dialog" aria-labelledby="list-leave-title" aria-describedby="list-leave-text" @close="onLeaveDialogClose">
      <h2 id="list-leave-title">{{ t('list.leaveTitle', { title: list.title }) }}</h2>
      <p id="list-leave-text">{{ t('list.leaveBody', { names: otherOwners }) }}</p>
      <form method="dialog" class="actions">
        <art-button variant="secondary">
          <button value="cancel" autofocus>{{ t('list.deleteCancel') }}</button>
        </art-button>
        <art-button>
          <button value="leave">{{ t('list.leaveConfirm') }}</button>
        </art-button>
      </form>
    </dialog>

    <dialog v-if="canManage && shared" ref="removeOwnerDialog" class="dialog" aria-labelledby="remove-owner-title" aria-describedby="remove-owner-text" @close="onRemoveOwnerClose">
      <h2 id="remove-owner-title">{{ t('list.removeOwnerTitle', { name: leaving?.name ?? '' }) }}</h2>
      <p id="remove-owner-text">{{ t('list.removeOwnerBody', { name: leaving?.name ?? '' }) }}</p>
      <form method="dialog" class="actions">
        <art-button variant="secondary">
          <button value="cancel" autofocus>{{ t('list.deleteCancel') }}</button>
        </art-button>
        <art-button class="danger">
          <button value="remove">{{ t('list.removeOwnerConfirm') }}</button>
        </art-button>
      </form>
    </dialog>

    <dialog v-if="canManage" ref="editDeleteDialog" class="dialog" aria-labelledby="edit-delete-title" aria-describedby="edit-delete-text" @close="onEditDeleteClose">
      <h2 id="edit-delete-title">{{ t('listEdit.deleteTitle', { n: selected.size }, selected.size) }}</h2>
      <p id="edit-delete-text">
        {{ t('listEdit.deleteBody') }}
        <template v-if="chosenElsewhere">{{ t('listEdit.deleteBodyElsewhere') }}</template>
      </p>
      <KeptForBuyers v-model="clearForBuyers" :several="selected.size > 1" />
      <form method="dialog" class="actions">
        <art-button variant="secondary">
          <button value="cancel" autofocus>{{ t('listEdit.deleteCancel') }}</button>
        </art-button>
        <art-button class="danger">
          <button value="delete">{{ t('listEdit.deleteConfirm') }}</button>
        </art-button>
      </form>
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
        <art-button variant="secondary">
          <button value="cancel" autofocus>{{ t('list.deleteCancel') }}</button>
        </art-button>
        <art-button>
          <button value="relink">{{ t('list.newLinkConfirm') }}</button>
        </art-button>
      </form>
    </dialog>

    <dialog v-if="canManage && !shared" ref="deleteDialog" class="dialog" aria-labelledby="list-delete-title" aria-describedby="list-delete-text" @close="onDeleteDialogClose">
      <h2 id="list-delete-title">{{ t('list.deleteTitle', { title: list.title }) }}</h2>
      <p id="list-delete-text">{{ t('list.deleteBody') }}</p>
      <KeptForBuyers v-model="clearForBuyers" several />
      <form method="dialog" class="actions">
        <art-button variant="secondary">
          <button value="cancel" autofocus>{{ t('list.deleteCancel') }}</button>
        </art-button>
        <art-button class="danger">
          <button value="delete">{{ t('list.deleteConfirm') }}</button>
        </art-button>
      </form>
    </dialog>
  </div>
</template>

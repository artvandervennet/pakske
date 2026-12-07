import type { InjectionKey } from 'vue'
import type { BuyerWish, ListSection, ListView, OwnerWish, PublicWish, ThreadMessage, WishView } from '#shared/schemas/list'
import type { ListPending, SectionPending, WishPending } from '#shared/utils/list-overlay'
import type { Price } from '#shared/utils/price'
import type { Sync } from '#shared/utils/sync'
import type { RowId } from '#shared/utils/temp-ids'
import type { WishChange } from '#shared/utils/wish-edit'

/** What a change ends with: null once the server took it, else what went wrong (for `parse`). */
export type ChangeFailure = unknown

/**
 * What a request about a row that was added at the press ends with when the server refused the
 * row: it is gone, as a row another owner deleted is.
 */
export const NOT_FOUND = { data: { code: 'not_found' } }

/** What is on its way, as the overlay takes it, while it is being put together. */
type Draft = Required<Pick<ListPending, 'ownersGone' | 'messagesGone' | 'threadsGone' | 'wishesAdded' | 'sectionsAdded' | 'messagesAdded'>> & ListPending & {
  wishes: Map<number, WishPending>
  sections: Map<number, SectionPending>
}

interface Entry<T> {
  sync: Sync<T>
  // The request for this thing. Set again by every change, so the one that goes out is the
  // latest (a batch delete has a request of its own).
  send: (value: T) => Promise<unknown>
  error: unknown
  // Lays the value that shows over the list.
  apply: (draft: Draft, value: T) => void
}

type SyncOptions<T> = { refusalDropsWaiting?: boolean, took?: (target: T, answer: unknown) => T }

/**
 * What the owner of a list, or someone giving on it, changes on its page shows at the press: the
 * list's title and note, a wish's text, links, amount and photo, a wish, a co-owner or a note
 * that goes away, and a group's name, fold and delete. The request goes out behind it, one per
 * thing at a time, the latest winning (createSync in shared/utils/sync.ts). A refusal takes that
 * thing back to what the server took last, and the change's promise answers with what went
 * wrong, for the words that show where they always did. `list` is the list as the server sent it
 * with what is on its way laid over it (overlayList in shared/utils/list-overlay.ts): the page
 * shows that.
 *
 * What someone adds shows at the press too: a wish, a group, a note, a message. It has a local id
 * until the server answers (shared/utils/temp-ids.ts), and then the one the server gave it, while
 * the page keeps drawing it as the same row (`keyOf`). A request about such a row waits for its
 * real id (`real`); when the server refuses the row, it goes, and so does what waited on it.
 *
 * A list that comes in doesn't overwrite a change on its way, and once nothing is on its way it
 * is the truth again, if it was asked for after the server took the last change (`servedAt`).
 * The list is fetched again once nothing is on its way, and after every refusal.
 *
 * Wishes and groups that are added, and changes to the groups (a name, a fold and a delete), go
 * in one line with the saves of the order (`inOrder`, from useListEdit), so they reach the server
 * in the order they were made. Notes go in a line per wish, messages in one per conversation.
 */
export function useListChanges(options: {
  served: Ref<ListView>
  servedAt: Ref<number>
  token: () => string
  refresh: () => Promise<unknown>
  inOrder: <T>(work: () => Promise<T>) => Promise<T>
  /** Resolves once every save of the order is done (useListEdit). */
  orderSaved: () => Promise<void>
}) {
  const version = ref(0)
  const entries = new Map<string, Entry<never>>()
  const running = new Set<Promise<unknown>>()
  const temp = createTempIds()
  const { user } = useUserSession()

  const syncing = () => [...entries.values()].some(entry => entry.sync.syncing)

  // Several answers that come together (a batch delete refused for every wish in it) ask for one
  // list, not one each.
  let refreshAsked = false
  function refreshSoon() {
    if (refreshAsked) return
    refreshAsked = true
    setTimeout(() => {
      refreshAsked = false
      void options.refresh()
    }, 0)
  }

  function entryFor<T>(key: string, apply: (draft: Draft, value: T) => void, same?: (a: T, b: T) => boolean, syncOptions: SyncOptions<T> = {}): Entry<T> {
    const found = entries.get(key) as Entry<T> | undefined
    if (found) return found
    const entry: Entry<T> = {
      send: () => Promise.resolve(),
      error: null,
      apply,
      sync: createSync<T>(value => entry.send(value), {
        changed: () => version.value++,
        saved: () => {
          if (!syncing()) refreshSoon()
        },
        failed: (error) => {
          entry.error = error
          // The thing may have changed or gone meanwhile, somewhere else.
          refreshSoon()
        },
      }, { same, ...syncOptions }),
    }
    entries.set(key, entry as unknown as Entry<never>)
    return entry
  }

  /** Counts `work` as on its way, for `settled`. */
  function track<T>(work: Promise<T>): Promise<T> {
    running.add(work)
    void work.then(() => running.delete(work), () => running.delete(work))
    return work
  }

  /** Shows `value` for the thing `key` names, and sends it with `send`. */
  function change<T>(
    key: string,
    value: T,
    send: (value: T) => Promise<unknown>,
    apply: (draft: Draft, value: T) => void,
    same?: (a: T, b: T) => boolean,
    syncOptions?: SyncOptions<T>,
  ): Promise<ChangeFailure | null> {
    const entry = entryFor(key, apply, same, syncOptions)
    entry.send = send
    return track(entry.sync.want(value).then(saved => (saved ? null : entry.error ?? new Error('not saved'))))
  }

  watch(options.servedAt, (at) => {
    for (const entry of entries.values()) entry.sync.refreshed(at)
  })

  const cache = new WeakMap<WishView, { key: string, shown: WishView }>()
  const list = computed<ListView>(() => {
    void version.value
    const draft: Draft = {
      ownersGone: [],
      messagesGone: [],
      threadsGone: [],
      wishesAdded: [],
      sectionsAdded: [],
      messagesAdded: [],
      wishes: new Map(),
      sections: new Map(),
    }
    for (const entry of entries.values()) {
      const held = entry.sync.held
      if (held) entry.apply(draft, held.value)
    }
    return overlayList(options.served.value, draft, cache)
  })

  // A change to a row that was added goes to the row as it is now: by its real id once it has one.
  const now = <T extends RowId>(id: T): T => temp.current(id) ?? id
  const wishOf = (draft: Draft, id: number) => {
    const found = draft.wishes.get(now(id)) ?? {}
    draft.wishes.set(now(id), found)
    return found
  }
  const sectionOf = (draft: Draft, id: number) => {
    const found = draft.sections.get(now(id)) ?? {}
    draft.sections.set(now(id), found)
    return found
  }

  /** The real id of a row, waiting for it if the row was just added; a refused row is gone. */
  async function realId<T extends RowId>(id: T): Promise<T> {
    const real = await temp.real(id)
    if (real === null) throw NOT_FOUND
    return real
  }

  const listUrl = () => `/api/lists/${options.token()}`
  const wishUrl = async (wishId: number) => `${listUrl()}/wishes/${await realId(wishId)}`
  const sectionUrl = async (sectionId: number) => `${listUrl()}/sections/${await realId(sectionId)}`
  const sameLinks = (a: string[], b: string[]) => a.length === b.length && a.every((url, at) => url === b[at])

  // Requests that must reach the server in the order they were made, one line per key.
  const lines = new Map<string, Promise<unknown>>()
  function inLine<T>(key: string, work: () => Promise<T>): Promise<T> {
    const result = (lines.get(key) ?? Promise.resolve()).then(work)
    lines.set(key, result.then(() => {}, () => {}))
    return result
  }

  /**
   * Sends what adds the row `id` and tells the rows that wait for its id what it is: the one the
   * server answered with, or none when it refused.
   */
  async function adding<T extends { id: RowId }>(id: RowId, request: () => Promise<T>): Promise<T> {
    try {
      const made = await request()
      temp.settle(id, made.id)
      return made
    }
    catch (error) {
      temp.settle(id, null)
      throw error
    }
  }

  /** The list's new title. */
  const renameList = (title: string) => change('title', title,
    value => $fetch(listUrl(), { method: 'PATCH', body: { title: value } }),
    (draft, value) => (draft.title = value))

  /** The list's note; null clears it. */
  const setNote = (note: string | null) => change('note', note,
    value => $fetch(listUrl(), { method: 'PATCH', body: { note: value } }),
    (draft, value) => (draft.note = value))

  /** One field of a wish: its title, description, links, amount or price. */
  function setWish(wishId: number, wishChange: WishChange): Promise<ChangeFailure | null> {
    const [field] = Object.keys(wishChange) as (keyof WishChange)[]
    if (!field) return Promise.resolve(null)
    if (field === 'price') return setPrice(wishId, wishChange.price ?? null)
    return change(`wish:${now(wishId)}:${field}`, wishChange[field],
      async value => $fetch(await wishUrl(wishId), { method: 'PATCH', body: { [field]: value } }),
      (draft, value) => Object.assign(wishOf(draft, wishId), { [field]: value }),
      field === 'urls' ? (a, b) => sameLinks(a as string[], b as string[]) : undefined,
      // The links go as one array, so what waits behind a refused edit still holds the refused
      // link: it is dropped with it rather than sent again inside the next change.
      { refusalDropsWaiting: field === 'urls' })
  }

  /**
   * A wish's price as its owner typed it, or null to take it off. It shows as a typed price;
   * the price of the wish's first link may come back with the next list.
   */
  const setPrice = (wishId: number, price: Price | null) => change(`wish:${now(wishId)}:price`, price,
    async value => $fetch(await wishUrl(wishId), { method: 'PATCH', body: { price: value } }),
    (draft, value) => (wishOf(draft, wishId).price = value && { ...value, fromLink: false }),
    (a, b) => a?.cents === b?.cents && a?.currency === b?.currency)

  /** Takes a wish's photo off; the cover of its first link may come back with the next list. */
  const removeImage = (wishId: number) => change(`wish:${now(wishId)}:image`, true,
    async () => $fetch(`${await wishUrl(wishId)}/image`, { method: 'DELETE' }),
    (draft, gone) => {
      if (gone) wishOf(draft, wishId).image = null
    })

  /**
   * A delete answered "not found" counts as done only when the list, asked again, is still the
   * viewer's at this address and lacks the thing (goneFrom): another owner deleted it. Otherwise
   * the "not found" was about the list (a new link, no longer an owner, deleted), and it stands.
   */
  async function goneAlready(error: unknown, what: { wish?: number, section?: number }) {
    notFoundIsDone(error)
    const answer = await $fetch<ListView | { movedTo: string }>(listUrl()).catch(() => null)
    if (!goneFrom(answer, what)) throw error
  }

  const markWishGone = (wishId: number) => (draft: Draft, gone: boolean) => {
    if (gone) wishOf(draft, wishId).gone = true
  }

  /**
   * Deletes a wish from the list; with `clearForBuyers` it is gone for whoever ticked it too. A
   * wish that is gone already (another owner deleted it) is deleted as asked.
   */
  const removeWish = (wishId: number, clearForBuyers: boolean) => change(`wish:${now(wishId)}:gone`, true,
    async () => {
      const url = await wishUrl(wishId)
      await $fetch(url, { method: 'DELETE', body: { clearForBuyers } }).catch(error => goneAlready(error, { wish: now(wishId) }))
    },
    markWishGone(wishId))

  /**
   * Deletes several wishes with one request, as edit mode does. Answers with the first failure. A
   * wish that was just added goes by the id the server gave it; one it refused is gone already.
   */
  async function removeWishes(wishIds: number[], clearForBuyers: boolean): Promise<ChangeFailure | null> {
    let request: Promise<unknown> | undefined
    const send = () => (request ??= Promise.all(wishIds.map(id => temp.real(id))).then((real) => {
      const known = real.filter(id => id !== null)
      return known.length ? $fetch(`${listUrl()}/wishes/delete`, { method: 'POST', body: { wishIds: known, clearForBuyers } }) : null
    }))
    const failures = await Promise.all(wishIds.map(id => change(`wish:${now(id)}:gone`, true, send, markWishGone(id))))
    return failures.find(failure => failure !== null) ?? null
  }

  /** Takes another owner off a wish. */
  const unlinkOwner = (wishId: number, ownerId: number) => change(`wish:${now(wishId)}:unlink:${ownerId}`, true,
    async () => $fetch(`${await wishUrl(wishId)}/owners/${ownerId}`, { method: 'DELETE' }),
    (draft, gone) => {
      if (!gone) return
      const wish = wishOf(draft, wishId)
      wish.unlinked = [...(wish.unlinked ?? []), ownerId]
    })

  /** Deletes a note of the viewer's own on a wish. */
  // A note or a message that was just written is deleted once it has its id; one the server
  // refused is gone already.
  const removeNote = (wishId: number, noteId: string) => change(`note:${noteId}:gone`, true,
    async () => {
      const id = await temp.real(noteId)
      if (id !== null) await $fetch(`/api/notes/${id}`, { method: 'DELETE' })
    },
    (draft, gone) => {
      if (!gone) return
      const wish = wishOf(draft, wishId)
      wish.notesGone = [...(wish.notesGone ?? []), now(noteId)]
    })

  /** Takes a co-owner off the list. */
  const removeOwner = (ownerId: number) => change(`owner:${ownerId}:gone`, true,
    () => $fetch(`${listUrl()}/owners/${ownerId}`, { method: 'DELETE' }),
    (draft, gone) => {
      if (gone) draft.ownersGone.push(ownerId)
    })

  /** Whether the group is being deleted, or was deleted from this page. */
  const sectionGoing = (sectionId: number) => !!entries.get(`section:${now(sectionId)}:gone`)?.sync.held?.value

  /**
   * A group's new name. In the same line as its delete, so it can't arrive after it; a name that
   * waited behind another one can still go out after a delete made meanwhile, and the group being
   * gone is then no refusal.
   */
  const renameSection = (sectionId: number, title: string) => change(`section:${now(sectionId)}:title`, title,
    value => options.inOrder(async () => $fetch(await sectionUrl(sectionId), { method: 'PATCH', body: { title: value } })
      .catch((error) => {
        if (!sectionGoing(sectionId)) throw error
        notFoundIsDone(error)
      })),
    (draft, value) => (sectionOf(draft, sectionId).title = value))

  /** Whether a group opens folded for everyone. */
  const foldSection = (sectionId: number, folded: boolean) => change(`section:${now(sectionId)}:folded`, folded,
    value => options.inOrder(async () => $fetch(await sectionUrl(sectionId), { method: 'PATCH', body: { folded: value } })),
    (draft, value) => (sectionOf(draft, sectionId).folded = value))

  /**
   * Deletes a group; its wishes stay on the list, without a group, or with `withWishes` go off it
   * too (gone for buyers at once with `clearForBuyers`, as a delete from edit mode). A group that
   * is gone already is deleted as asked when its wishes were to stay; when they were to go, its
   * wishes may still be on the list (another owner deleted the group and kept them), so that
   * "not found" is a refusal and the wishes come back with it.
   */
  const deleteSection = (sectionId: number, how: { withWishes?: boolean, clearForBuyers?: boolean } = {}) => change(`section:${now(sectionId)}:gone`, how,
    () => options.inOrder(async () => {
      // A group that was just added is deleted by its real id; one the server refused to add is
      // gone already, and the wishes shown in it were never in it on the server.
      const real = await temp.real(sectionId)
      if (real === null) return
      const body = how.withWishes ? { withWishes: true, ...(how.clearForBuyers && { clearForBuyers: true }) } : {}
      await $fetch(`${listUrl()}/sections/${real}`, { method: 'DELETE', body }).catch((error) => {
        if (how.withWishes) throw error
        return goneAlready(error, { section: real })
      })
    }),
    (draft, value) => {
      if (!value) return
      const section = sectionOf(draft, sectionId)
      section.gone = true
      if (value.withWishes) section.withWishes = true
    })

  /** Deletes a message of the viewer's own. A conversation left without one goes with it. */
  // Deletes of messages and conversations on their way: a message written meanwhile waits for
  // them, so it can't land in a conversation that is going (createRemovals). That includes the
  // delete of a message that is itself still being sent.
  const removals = createRemovals()

  const removeMessage = (messageId: string) => removals.add(change(`message:${messageId}:gone`, true,
    async () => {
      const id = await temp.real(messageId)
      if (id !== null) await $fetch(`/api/messages/${id}`, { method: 'DELETE' })
    },
    (draft, gone) => {
      if (gone) draft.messagesGone.push(now(messageId))
    }))

  /** Deletes a conversation on a list of the viewer's own. */
  const removeThread = (threadId: string) => removals.add(change(`thread:${threadId}:gone`, true,
    () => $fetch(`${listUrl()}/threads/${threadId}`, { method: 'DELETE' }),
    (draft, gone) => {
      if (gone) draft.threadsGone.push(threadId)
    }))

  // An added row shows by its real id from the moment the server gave it, together with the
  // order on screen (useListEdit's `swap`), and goes the moment the server refuses it. A wish
  // added into a group that was just added too follows that group to its real id, or out of it
  // when the group was refused, as the server has it then. The same object while it can.
  temp.onSettle(() => version.value++)
  const asNow = new WeakMap<object, { key: string, shown: object }>()
  function rowNow<T extends { id: RowId, section?: number | null }>(row: T): T | null {
    const id = temp.current(row.id)
    if (id === null) return null
    const section = row.section === undefined || row.section === null ? row.section : temp.current(row.section)
    if (id === row.id && section === row.section) return row
    const key = `${id}:${section}`
    const known = asNow.get(row)
    if (known?.key === key) return known.shown as T
    const shown = { ...row, id, ...(row.section !== undefined && { section }) }
    asNow.set(row, { key, shown })
    return shown
  }

  /**
   * Adds a wish at the bottom of the list, or of the group `sectionId`, at the press, from what was
 * typed for it: a title, a link, or both (shared/utils/wish-text.ts). Answers its
   * local id, and once the server answered null or what went wrong. Its request goes in line with
   * the order's saves, so wishes added one after another arrive in that order.
   */
  function addWish(text: string, sectionId: number | null): { id: number, done: Promise<ChangeFailure | null> } {
    const id = temp.number()
    const at = new Date().toISOString()
    // A link in what was typed is the wish's link, and a link alone goes under its shop's name
    // until the server has read the product's from its page.
    const { title, urls, titleFromLink } = wishFromText(text)
    const typed = urls.length ? { title, urls, ...(titleFromLink ? { titleFromLink } : {}) } : { title }
    // An owner's wish carries nothing of what anyone bought: nothing here can show early.
    const row: OwnerWish = {
      id, title, description: null, urls, image: null, imageFromLink: false, quantity: 1, price: null, createdAt: at, updatedAt: at,
      role: 'owner', mine: 0, sharedWith: [], coOwners: [], alsoElsewhere: false, section: sectionId,
    }
    const done = change<WishView | null>(`added:${id}`, row,
      () => options.inOrder(() => adding(id, async () => {
        // A group that was refused meanwhile is none: the wish is added all the same, as the
        // server does for a group that is gone.
        const section = sectionId === null ? null : await temp.real(sectionId)
        return $fetch<PublicWish>(`${listUrl()}/wishes`, { method: 'POST', body: section === null ? typed : { ...typed, section } })
      })),
      (draft, value) => {
        const shown = value && rowNow(value)
        if (shown) draft.wishesAdded.push(shown)
      },
      undefined,
      // What the server made of it (its id, the times), in the group it went to.
      { took: (value, made) => value && rowNow({ ...value, ...(made as PublicWish), section: value.section }) })
    return { id, done }
  }

  /** Adds a group after the others at the press, as `addWish` adds a wish. */
  function addSection(title: string): { id: number, done: Promise<ChangeFailure | null> } {
    const id = temp.number()
    const done = change<ListSection | null>(`added:${id}`, { id, title, folded: false },
      () => options.inOrder(() => adding(id, () => $fetch<ListSection>(`${listUrl()}/sections`, { method: 'POST', body: { title } }))),
      (draft, value) => {
        const shown = value && rowNow(value)
        if (shown) draft.sectionsAdded.push(shown)
      },
      undefined,
      { took: (value, made) => value && { ...value, id: (made as ListSection).id } })
    return { id, done }
  }

  // What the server refused of what someone typed (a note, a wish in a + row), kept here and not
  // in the field: the field may be gone by the time the refusal comes (shared/utils/refused-drafts.ts).
  // A field takes it back when it is there (useRefusedDraft); while none is, the page says it.
  const drafts = reactive(createDrafts())
  const { parse } = useApiError()

  /** Keeps `text`, refused with `failure`, for the field at `place`; `field` is the field's own name. */
  function refused(place: string, text: string, failure: ChangeFailure, field: string, about?: string) {
    const parsed = parse(failure)
    const onField = parsed.fields[field] !== undefined
    giveBack(drafts, place, { text, reason: onField ? parsed.fields[field]! : parsed.message, onField, about })
  }

  /**
   * A note the viewer writes on a wish they give on, under the others, at the press. A refusal
   * keeps the text for the wish's note field (`notes:<wish>`); `about` is the wish's title, for
   * the line the page shows while the card is folded.
   */
  function addNote(wishId: number, body: string, about: string): Promise<ChangeFailure | null> {
    const id = temp.text()
    const note: BuyerWish['notes'][number] = { id, author: user.value?.displayName ?? null, body, createdAt: new Date().toISOString(), mine: true }
    return change<typeof note | null>(`added:${id}`, note,
      () => inLine(`notes:${wishId}`, () => adding(id, async () => $fetch<{ id: string }>(`${await wishUrl(wishId)}/notes`, { method: 'POST', body: { body } }))),
      (draft, value) => {
        const shown = value && rowNow(value)
        if (!shown) return
        const wish = wishOf(draft, wishId)
        wish.notesAdded = [...(wish.notesAdded ?? []), shown]
      },
      undefined,
      { took: (value, made) => value && { ...value, id: (made as { id: string }).id } })
      .then((failure) => {
        if (failure !== null) refused(`notes:${wishId}`, body, failure, 'body', about)
        return failure
      })
  }

  /**
   * A message the viewer writes, at the end of the conversation `thread` (an owner's answer), or
   * of their own (`thread` left out). Their own conversation, when they have none yet, shows at
   * once with a local id, and the request goes without one: the server makes it.
   */
  function sendMessage(body: string, thread?: string): Promise<ChangeFailure | null> {
    const id = temp.text()
    const fromOwner = thread !== undefined
    const message: ThreadMessage = { id, fromOwner, owner: fromOwner ? user.value?.displayName ?? null : null, mine: true, body, createdAt: new Date().toISOString() }
    type Sent = { thread: string, message: ThreadMessage }
    // The deletes on their way now, not later ones: this message's own delete waits for its id.
    const deletesBefore = removals.before()
    return change<Sent | null>(`added:${id}`, { thread: thread ?? temp.text(), message },
      () => inLine(`messages:${thread ?? ''}`, () => adding(id, async () => {
        await deletesBefore()
        return $fetch<{ id: string, thread: string }>(`${listUrl()}/messages`, { method: 'POST', body: { body, thread } })
      })),
      (draft, value) => {
        const shown = value && rowNow(value.message)
        if (shown) draft.messagesAdded.push(shown === value.message ? value : { thread: value.thread, message: shown })
      },
      undefined,
      { took: (value, made) => value && { thread: (made as { thread: string }).thread, message: { ...value.message, id: (made as { id: string }).id } } })
  }

  /** When the list the page has was asked for (syncStamp), for the ticks. */
  const servedAt = computed(() => options.servedAt.value)

  /**
   * Resolves once nothing is on its way, the order's saves and the ticks included, for what must
   * find the list as it shows (leaving it, a new link).
   */
  async function settled() {
    do {
      while (running.size) await Promise.allSettled([...running])
      await options.orderSaved()
    } while (running.size)
  }

  // What went wrong with a wish's delete or unlink, said in its card. Kept here, not in the card,
  // since a deleted wish's card is gone by the time a refusal brings it back.
  const cardErrors = reactive(new Map<number, string>())

  return {
    list,
    servedAt,
    cardErrors,
    drafts,
    refused,
    renameList,
    setNote,
    setWish,
    removeImage,
    removeWish,
    removeWishes,
    unlinkOwner,
    removeNote,
    removeOwner,
    renameSection,
    foldSection,
    deleteSection,
    removeMessage,
    removeThread,
    addWish,
    addSection,
    addNote,
    sendMessage,
    settled,
    track,
    /** The real id of a row that was just added, once the server gave it; null when it refused the row. */
    real: temp.real,
    /** The real id if it is there already, null for a refused row, else the id itself. */
    current: temp.current,
    /** What the page draws a row by: the same before and after the row got its real id. */
    keyOf: temp.keyOf,
    /** Runs `then` each time a row that was added gets its real id, or is refused (null). */
    onSettle: temp.onSettle,
  }
}

export type ListChanges = ReturnType<typeof useListChanges>

const key: InjectionKey<ListChanges> = Symbol('list-changes')

/** For the list's page, so its rows and groups change the list through it. */
export function provideListChanges(changes: ListChanges) {
  provide(key, changes)
}

/** The page's changes, for a row or a group on it. */
export function injectListChanges(): ListChanges {
  const changes = inject(key, null)
  if (!changes) throw new Error('A list’s changes are only there on its page.')
  return changes
}

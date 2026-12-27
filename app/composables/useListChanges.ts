import type { InjectionKey } from 'vue'
import type { BuyerWish, ListSection, ListView, OwnerWish, PublicWish, ThreadMessage, WishView } from '#shared/schemas/list'
import type { ListPending, SectionPending, WishPending } from '#shared/utils/list-overlay'
import type { Price } from '#shared/utils/price'
import type { Sync } from '#shared/utils/sync'
import type { RowId } from '#shared/utils/temp-ids'
import type { WishChange } from '#shared/utils/wish-edit'

export type ChangeFailure = unknown

export const NOT_FOUND = { data: { code: 'not_found' } }

type Draft = Required<Pick<ListPending, 'ownersGone' | 'messagesGone' | 'threadsGone' | 'wishesAdded' | 'sectionsAdded' | 'messagesAdded' | 'messagesEdited'>> & ListPending & {
  wishes: Map<number, WishPending>
  sections: Map<number, SectionPending>
}

interface Entry<T> {
  sync: Sync<T>
  send: (value: T) => Promise<unknown>
  error: unknown
  apply: (draft: Draft, value: T) => void
}

type SyncOptions<T> = { refusalDropsWaiting?: boolean, took?: (target: T, answer: unknown) => T }

export function useListChanges(options: {
  served: Ref<ListView>
  servedAt: Ref<number>
  token: () => string
  refresh: () => Promise<unknown>
  inOrder: <T>(work: () => Promise<T>) => Promise<T>
  orderSaved: () => Promise<void>
}) {
  const version = ref(0)
  const entries = new Map<string, Entry<never>>()
  const running = new Set<Promise<unknown>>()
  const temp = createTempIds()
  const { user } = useUserSession()

  const syncing = () => [...entries.values()].some(entry => entry.sync.syncing)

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
          refreshSoon()
        },
      }, { same, ...syncOptions }),
    }
    entries.set(key, entry as unknown as Entry<never>)
    return entry
  }

  function track<T>(work: Promise<T>): Promise<T> {
    running.add(work)
    void work.then(() => running.delete(work), () => running.delete(work))
    return work
  }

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
      messagesEdited: [],
      wishes: new Map(),
      sections: new Map(),
    }
    for (const entry of entries.values()) {
      const held = entry.sync.held
      if (held) entry.apply(draft, held.value)
    }
    return overlayList(options.served.value, draft, cache)
  })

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

  async function realId<T extends RowId>(id: T): Promise<T> {
    const real = await temp.real(id)
    if (real === null) throw NOT_FOUND
    return real
  }

  const listUrl = () => `/api/lists/${options.token()}`
  const wishUrl = async (wishId: number) => `${listUrl()}/wishes/${await realId(wishId)}`
  const sectionUrl = async (sectionId: number) => `${listUrl()}/sections/${await realId(sectionId)}`
  const sameLinks = (a: string[], b: string[]) => a.length === b.length && a.every((url, at) => url === b[at])

  const lines = new Map<string, Promise<unknown>>()
  function inLine<T>(key: string, work: () => Promise<T>): Promise<T> {
    const result = (lines.get(key) ?? Promise.resolve()).then(work)
    lines.set(key, result.then(() => {}, () => {}))
    return result
  }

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

  const renameList = (title: string) => change('title', title,
    value => $fetch(listUrl(), { method: 'PATCH', body: { title: value } }),
    (draft, value) => (draft.title = value))

  const setNote = (note: string | null) => change('note', note,
    value => $fetch(listUrl(), { method: 'PATCH', body: { note: value } }),
    (draft, value) => (draft.note = value))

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

  const setPrice = (wishId: number, price: Price | null) => change(`wish:${now(wishId)}:price`, price,
    async value => $fetch(await wishUrl(wishId), { method: 'PATCH', body: { price: value } }),
    (draft, value) => (wishOf(draft, wishId).price = value && { ...value, fromLink: false }),
    (a, b) => a?.cents === b?.cents && a?.currency === b?.currency)

  const removeImage = (wishId: number) => change(`wish:${now(wishId)}:image`, true,
    async () => $fetch(`${await wishUrl(wishId)}/image`, { method: 'DELETE' }),
    (draft, gone) => {
      if (gone) wishOf(draft, wishId).image = null
    })

  async function goneAlready(error: unknown, what: { wish?: number, section?: number }) {
    notFoundIsDone(error)
    const answer = await $fetch<ListView | { movedTo: string }>(listUrl()).catch(() => null)
    if (!goneFrom(answer, what)) throw error
  }

  const markWishGone = (wishId: number) => (draft: Draft, gone: boolean) => {
    if (gone) wishOf(draft, wishId).gone = true
  }

  const removeWish = (wishId: number, clearForBuyers: boolean) => change(`wish:${now(wishId)}:gone`, true,
    async () => {
      const url = await wishUrl(wishId)
      await $fetch(url, { method: 'DELETE', body: { clearForBuyers } }).catch(error => goneAlready(error, { wish: now(wishId) }))
    },
    markWishGone(wishId))

  async function removeWishes(wishIds: number[], clearForBuyers: boolean): Promise<ChangeFailure | null> {
    let request: Promise<unknown> | undefined
    const send = () => (request ??= Promise.all(wishIds.map(id => temp.real(id))).then((real) => {
      const known = real.filter(id => id !== null)
      return known.length ? $fetch(`${listUrl()}/wishes/delete`, { method: 'POST', body: { wishIds: known, clearForBuyers } }) : null
    }))
    const failures = await Promise.all(wishIds.map(id => change(`wish:${now(id)}:gone`, true, send, markWishGone(id))))
    return failures.find(failure => failure !== null) ?? null
  }

  const unlinkOwner = (wishId: number, ownerId: number) => change(`wish:${now(wishId)}:unlink:${ownerId}`, true,
    async () => $fetch(`${await wishUrl(wishId)}/owners/${ownerId}`, { method: 'DELETE' }),
    (draft, gone) => {
      if (!gone) return
      const wish = wishOf(draft, wishId)
      wish.unlinked = [...(wish.unlinked ?? []), ownerId]
    })

  const showOwners = (wishId: number, shown: boolean) => change(`wish:${now(wishId)}:showOwners`, shown,
    async value => $fetch(await wishUrl(wishId), { method: 'PATCH', body: { hideOwners: !value } }),
    (draft, value) => (wishOf(draft, wishId).hideOwners = !value))

  const showLists = (wishId: number, shown: boolean) => change(`wish:${now(wishId)}:showLists`, shown,
    async value => $fetch(`${await wishUrl(wishId)}/lists-shown`, { method: 'PUT', body: { shown: value } }),
    (draft, value) => (wishOf(draft, wishId).listsShown = value))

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

  const going = (key: string) => !!entries.get(key)?.sync.held?.value

  /** A note that is being deleted too counts as edited: the two requests can arrive in either order. */
  const editNote = (wishId: number, noteId: string, body: string) => change(`note:${now(noteId)}:body`, body.trim(),
    async value => $fetch(`/api/notes/${await realId(noteId)}`, { method: 'PATCH', body: { body: value } })
      .catch((error) => {
        if (!going(`note:${noteId}:gone`) && !going(`note:${now(noteId)}:gone`)) throw error
        notFoundIsDone(error)
      }),
    (draft, value) => {
      const wish = wishOf(draft, wishId)
      wish.notesEdited = [...(wish.notesEdited ?? []), { id: now(noteId), body: value }]
    })

  const removeOwner = (ownerId: number) => change(`owner:${ownerId}:gone`, true,
    () => $fetch(`${listUrl()}/owners/${ownerId}`, { method: 'DELETE' }),
    (draft, gone) => {
      if (gone) draft.ownersGone.push(ownerId)
    })

  const sectionGoing = (sectionId: number) => !!entries.get(`section:${now(sectionId)}:gone`)?.sync.held?.value

  /** In the same line as its delete, so it can't arrive after it. */
  const renameSection = (sectionId: number, title: string) => change(`section:${now(sectionId)}:title`, title,
    value => options.inOrder(async () => $fetch(await sectionUrl(sectionId), { method: 'PATCH', body: { title: value } })
      .catch((error) => {
        if (!sectionGoing(sectionId)) throw error
        notFoundIsDone(error)
      })),
    (draft, value) => (sectionOf(draft, sectionId).title = value))

  const foldSection = (sectionId: number, folded: boolean) => change(`section:${now(sectionId)}:folded`, folded,
    value => options.inOrder(async () => $fetch(await sectionUrl(sectionId), { method: 'PATCH', body: { folded: value } })),
    (draft, value) => (sectionOf(draft, sectionId).folded = value))

  const deleteSection = (sectionId: number, how: { withWishes?: boolean, clearForBuyers?: boolean } = {}) => change(`section:${now(sectionId)}:gone`, how,
    () => options.inOrder(async () => {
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

  const editMessage = (messageId: string, body: string) => change(`message:${now(messageId)}:body`, body.trim(),
    async value => $fetch(`/api/messages/${await realId(messageId)}`, { method: 'PATCH', body: { body: value } })
      .catch((error) => {
        if (!going(`message:${messageId}:gone`) && !going(`message:${now(messageId)}:gone`)) throw error
        notFoundIsDone(error)
      }),
    (draft, value) => {
      draft.messagesEdited.push({ id: now(messageId), body: value })
    })

  const removeThread = (threadId: string) => removals.add(change(`thread:${threadId}:gone`, true,
    () => $fetch(`${listUrl()}/threads/${threadId}`, { method: 'DELETE' }),
    (draft, gone) => {
      if (gone) draft.threadsGone.push(threadId)
    }))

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

  function addWish(text: string, sectionId: number | null): { id: number, done: Promise<ChangeFailure | null> } {
    const id = temp.number()
    const at = new Date().toISOString()
    const { title, urls, titleFromLink } = wishFromText(text)
    const typed = urls.length ? { title, urls, ...(titleFromLink ? { titleFromLink } : {}) } : { title }
    const row: OwnerWish = {
      id, title, description: null, urls, image: null, imageFromLink: false, quantity: 1, price: null, createdAt: at, updatedAt: at,
      role: 'owner', mine: 0, got: [], gives: 0, sharedWith: [], alsoOn: [], coOwners: [], alsoElsewhere: false,
      hideOwners: false, otherLists: [], listsShown: false, section: sectionId,
    }
    const done = change<WishView | null>(`added:${id}`, row,
      () => options.inOrder(() => adding(id, async () => {
        const section = sectionId === null ? null : await temp.real(sectionId)
        return $fetch<PublicWish>(`${listUrl()}/wishes`, { method: 'POST', body: section === null ? typed : { ...typed, section } })
      })),
      (draft, value) => {
        const shown = value && rowNow(value)
        if (shown) draft.wishesAdded.push(shown)
      },
      undefined,
      { took: (value, made) => value && rowNow({ ...value, ...(made as PublicWish), section: value.section }) })
    return { id, done }
  }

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

  const drafts = reactive(createDrafts())
  const { parse } = useApiError()

  function refused(place: string, text: string, failure: ChangeFailure, field: string, about?: string) {
    const parsed = parse(failure)
    const onField = parsed.fields[field] !== undefined
    giveBack(drafts, place, { text, reason: onField ? parsed.fields[field]! : parsed.message, onField, about })
  }

  function addNote(wishId: number, body: string, about: string): Promise<ChangeFailure | null> {
    const id = temp.text()
    const note: BuyerWish['notes'][number] = { id, author: user.value?.displayName ?? null, body, createdAt: new Date().toISOString(), mine: true, edited: false }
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

  function sendMessage(body: string, thread?: string): Promise<ChangeFailure | null> {
    const id = temp.text()
    const fromOwner = thread !== undefined
    const message: ThreadMessage = { id, fromOwner, owner: fromOwner ? user.value?.displayName ?? null : null, mine: true, body, createdAt: new Date().toISOString(), edited: false }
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

  const servedAt = computed(() => options.servedAt.value)

  async function settled() {
    do {
      while (running.size) await Promise.allSettled([...running])
      await options.orderSaved()
    } while (running.size)
  }

  const cardErrors = reactive(new Map<number, string>())
  // Kept here, not in the component: the wish can be folded before the server answers.
  const refusedEdits = reactive(new Map<RowId, { text: string, reason: string }>())

  return {
    list,
    servedAt,
    cardErrors,
    refusedEdits,
    drafts,
    refused,
    renameList,
    setNote,
    setWish,
    removeImage,
    removeWish,
    removeWishes,
    unlinkOwner,
    showOwners,
    showLists,
    removeNote,
    editNote,
    removeOwner,
    renameSection,
    foldSection,
    deleteSection,
    removeMessage,
    editMessage,
    removeThread,
    addWish,
    addSection,
    addNote,
    sendMessage,
    settled,
    track,
    idle: () => running.size === 0,
    real: temp.real,
    current: temp.current,
    keyOf: temp.keyOf,
    onSettle: temp.onSettle,
  }
}

export type ListChanges = ReturnType<typeof useListChanges>

const key: InjectionKey<ListChanges> = Symbol('list-changes')

export function provideListChanges(changes: ListChanges) {
  provide(key, changes)
}

export function injectListChanges(): ListChanges {
  const changes = inject(key, null)
  if (!changes) throw new Error('A list’s changes are only there on its page.')
  return changes
}

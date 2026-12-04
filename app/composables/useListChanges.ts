import type { InjectionKey } from 'vue'
import type { ListView, WishView } from '#shared/schemas/list'
import type { ListPending, SectionPending, WishPending } from '#shared/utils/list-overlay'
import type { Sync } from '#shared/utils/sync'
import type { WishChange } from '#shared/utils/wish-edit'

/** What a change ends with: null once the server took it, else what went wrong (for `parse`). */
export type ChangeFailure = unknown

/** What is on its way, as the overlay takes it, while it is being put together. */
type Draft = Required<Pick<ListPending, 'ownersGone'>> & ListPending & {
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

/**
 * What the owner of a list, or someone giving on it, changes on its page shows at the press: the
 * list's title and note, a wish's text, links and amount, a wish, a co-owner or a note that goes
 * away, and a group's name, fold and delete. The request goes out behind it, one per thing at a
 * time, the latest winning (createSync in shared/utils/sync.ts). A refusal takes that thing back
 * to what the server took last, and the change's promise answers with what went wrong, for the
 * words that show where they always did. `list` is the list as the server sent it with what is
 * on its way laid over it (overlayList in shared/utils/list-overlay.ts): the page shows that.
 *
 * A list that comes in doesn't overwrite a change on its way, and once nothing is on its way it
 * is the truth again, if it was asked for after the server took the last change (`servedAt`).
 * The list is fetched again once nothing is on its way, and after every refusal.
 *
 * Changes to the groups, a fold and a delete, go in one line with the saves of the order
 * (`inOrder`, from useListEdit), so a move and a delete reach the server in the order they were
 * made.
 */
export function useListChanges(options: {
  served: Ref<ListView>
  servedAt: Ref<number>
  token: () => string
  refresh: () => Promise<unknown>
  inOrder: <T>(work: () => Promise<T>) => Promise<T>
}) {
  const version = ref(0)
  const entries = new Map<string, Entry<never>>()
  const running = new Set<Promise<unknown>>()

  const syncing = () => [...entries.values()].some(entry => entry.sync.syncing)

  function entryFor<T>(key: string, apply: (draft: Draft, value: T) => void, same?: (a: T, b: T) => boolean): Entry<T> {
    const found = entries.get(key) as Entry<T> | undefined
    if (found) return found
    const entry: Entry<T> = {
      send: () => Promise.resolve(),
      error: null,
      apply,
      sync: createSync<T>(value => entry.send(value), {
        changed: () => version.value++,
        saved: () => {
          if (!syncing()) void options.refresh()
        },
        failed: (error) => {
          entry.error = error
          // The thing may have changed or gone meanwhile, somewhere else.
          void options.refresh()
        },
      }, { same }),
    }
    entries.set(key, entry as unknown as Entry<never>)
    return entry
  }

  /** Shows `value` for the thing `key` names, and sends it with `send`. */
  function change<T>(
    key: string,
    value: T,
    send: (value: T) => Promise<unknown>,
    apply: (draft: Draft, value: T) => void,
    same?: (a: T, b: T) => boolean,
  ): Promise<ChangeFailure | null> {
    const entry = entryFor(key, apply, same)
    entry.send = send
    const done = entry.sync.want(value).then(saved => (saved ? null : entry.error ?? new Error('not saved')))
    running.add(done)
    void done.finally(() => running.delete(done))
    return done
  }

  watch(options.servedAt, (at) => {
    for (const entry of entries.values()) entry.sync.refreshed(at)
  })

  const cache = new WeakMap<WishView, { key: string, shown: WishView }>()
  const list = computed<ListView>(() => {
    void version.value
    const draft: Draft = { ownersGone: [], wishes: new Map(), sections: new Map() }
    for (const entry of entries.values()) {
      const held = entry.sync.held
      if (held) entry.apply(draft, held.value)
    }
    return overlayList(options.served.value, draft, cache)
  })

  const wishOf = (draft: Draft, id: number) => {
    const found = draft.wishes.get(id) ?? {}
    draft.wishes.set(id, found)
    return found
  }
  const sectionOf = (draft: Draft, id: number) => {
    const found = draft.sections.get(id) ?? {}
    draft.sections.set(id, found)
    return found
  }
  const listUrl = () => `/api/lists/${options.token()}`
  const wishUrl = (wishId: number) => `${listUrl()}/wishes/${wishId}`
  const sectionUrl = (sectionId: number) => `${listUrl()}/sections/${sectionId}`
  const sameLinks = (a: string[], b: string[]) => a.length === b.length && a.every((url, at) => url === b[at])

  /** The list's new title. */
  const renameList = (title: string) => change('title', title,
    value => $fetch(listUrl(), { method: 'PATCH', body: { title: value } }),
    (draft, value) => (draft.title = value))

  /** The list's note; null clears it. */
  const setNote = (note: string | null) => change('note', note,
    value => $fetch(listUrl(), { method: 'PATCH', body: { note: value } }),
    (draft, value) => (draft.note = value))

  /** One field of a wish: its title, description, links or amount. */
  function setWish(wishId: number, wishChange: WishChange): Promise<ChangeFailure | null> {
    const [field] = Object.keys(wishChange) as (keyof WishChange)[]
    if (!field) return Promise.resolve(null)
    return change(`wish:${wishId}:${field}`, wishChange[field],
      value => $fetch(wishUrl(wishId), { method: 'PATCH', body: { [field]: value } }),
      (draft, value) => Object.assign(wishOf(draft, wishId), { [field]: value }),
      field === 'urls' ? (a, b) => sameLinks(a as string[], b as string[]) : undefined)
  }

  const markWishGone = (wishId: number) => (draft: Draft, gone: boolean) => {
    if (gone) wishOf(draft, wishId).gone = true
  }

  /** Deletes a wish from the list; with `clearForBuyers` it is gone for whoever ticked it too. */
  const removeWish = (wishId: number, clearForBuyers: boolean) => change(`wish:${wishId}:gone`, true,
    () => $fetch(wishUrl(wishId), { method: 'DELETE', body: { clearForBuyers } }),
    markWishGone(wishId))

  /** Deletes several wishes with one request, as edit mode does. Answers with the first failure. */
  async function removeWishes(wishIds: number[], clearForBuyers: boolean): Promise<ChangeFailure | null> {
    let request: Promise<unknown> | undefined
    const send = () => (request ??= $fetch(`${listUrl()}/wishes/delete`, { method: 'POST', body: { wishIds, clearForBuyers } }))
    const failures = await Promise.all(wishIds.map(id => change(`wish:${id}:gone`, true, send, markWishGone(id))))
    return failures.find(failure => failure !== null) ?? null
  }

  /** Takes another owner off a wish. */
  const unlinkOwner = (wishId: number, ownerId: number) => change(`wish:${wishId}:unlink:${ownerId}`, true,
    () => $fetch(`${wishUrl(wishId)}/owners/${ownerId}`, { method: 'DELETE' }),
    (draft, gone) => {
      if (!gone) return
      const wish = wishOf(draft, wishId)
      wish.unlinked = [...(wish.unlinked ?? []), ownerId]
    })

  /** Deletes a note of the viewer's own on a wish. */
  const removeNote = (wishId: number, noteId: string) => change(`note:${noteId}:gone`, true,
    () => $fetch(`/api/notes/${noteId}`, { method: 'DELETE' }),
    (draft, gone) => {
      if (!gone) return
      const wish = wishOf(draft, wishId)
      wish.notesGone = [...(wish.notesGone ?? []), noteId]
    })

  /** Takes a co-owner off the list. */
  const removeOwner = (ownerId: number) => change(`owner:${ownerId}:gone`, true,
    () => $fetch(`${listUrl()}/owners/${ownerId}`, { method: 'DELETE' }),
    (draft, gone) => {
      if (gone) draft.ownersGone.push(ownerId)
    })

  /** A group's new name. */
  const renameSection = (sectionId: number, title: string) => change(`section:${sectionId}:title`, title,
    value => $fetch(sectionUrl(sectionId), { method: 'PATCH', body: { title: value } }),
    (draft, value) => (sectionOf(draft, sectionId).title = value))

  /** Whether a group opens folded for everyone. */
  const foldSection = (sectionId: number, folded: boolean) => change(`section:${sectionId}:folded`, folded,
    value => options.inOrder(() => $fetch(sectionUrl(sectionId), { method: 'PATCH', body: { folded: value } })),
    (draft, value) => (sectionOf(draft, sectionId).folded = value))

  /** Deletes a group; its wishes stay on the list, without a group. */
  const deleteSection = (sectionId: number) => change(`section:${sectionId}:gone`, true,
    () => options.inOrder(() => $fetch(sectionUrl(sectionId), { method: 'DELETE' })),
    (draft, gone) => {
      if (gone) sectionOf(draft, sectionId).gone = true
    })

  /** Resolves once nothing is on its way, for what must find the list as it shows (leaving it). */
  async function settled() {
    while (running.size) await Promise.allSettled([...running])
  }

  // What went wrong with a wish's delete or unlink, said in its card. Kept here, not in the card,
  // since a deleted wish's card is gone by the time a refusal brings it back.
  const cardErrors = reactive(new Map<number, string>())

  return { list, cardErrors, renameList, setNote, setWish, removeWish, removeWishes, unlinkOwner, removeNote, removeOwner, renameSection, foldSection, deleteSection, settled }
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

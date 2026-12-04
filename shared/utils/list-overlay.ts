import type { ListSection, ListView, WishView } from '../schemas/list'

// A list's page shows what its viewer changed before the server has it (useListChanges.ts): the
// list as it came, with what is on its way laid over it. Only what the viewer typed or took away
// is laid over: nothing here adds a row, a name or a number the list didn't have, so the page
// never shows anyone more than the server sent them. A removal leaves a row out rather than
// taking it off a copy, so a removal that is undone has the row back where the list has it.

/** What is on its way for one wish. A field that is there holds the value to show. */
export interface WishPending {
  title?: string
  description?: string | null
  urls?: string[]
  quantity?: number | null
  /** Being deleted from the list. */
  gone?: boolean
  /** Other owners of the wish being unlinked, by id. */
  unlinked?: number[]
  /** The viewer's own notes on it being deleted, by id. */
  notesGone?: string[]
}

/** What is on its way for one group. */
export interface SectionPending {
  title?: string
  folded?: boolean
  gone?: boolean
}

/** What is on its way for a list. */
export interface ListPending {
  title?: string
  note?: string | null
  /** Co-owners of the list being removed, by id. */
  ownersGone?: number[]
  wishes?: ReadonlyMap<number, WishPending>
  sections?: ReadonlyMap<number, SectionPending>
  /** Messages of the viewer's own being deleted, by id. */
  messagesGone?: string[]
  /** Conversations an owner is deleting, by id. */
  threadsGone?: string[]
}

const has = <T extends object>(pending: T, key: keyof T) => Object.hasOwn(pending, key)

/** The list without one occurrence of `name`, preferring the one at `at`. */
function withoutName(names: string[], name: string, at: number): string[] {
  const index = names[at] === name ? at : names.lastIndexOf(name)
  return index === -1 ? names : names.filter((_, other) => other !== index)
}

function overlayWish(wish: WishView, pending: WishPending): WishView {
  const shown = { ...wish } as WishView
  if (has(pending, 'title')) shown.title = pending.title!
  if (has(pending, 'description')) shown.description = pending.description!
  if (has(pending, 'urls')) shown.urls = pending.urls!
  if (has(pending, 'quantity')) shown.quantity = pending.quantity!
  if (shown.role === 'owner' && pending.unlinked?.length) {
    let sharedWith = shown.sharedWith
    for (const id of pending.unlinked) {
      const person = shown.coOwners.find(other => other.id === id)
      if (person) sharedWith = withoutName(sharedWith, person.name, sharedWith.indexOf(person.name))
    }
    shown.sharedWith = sharedWith
    shown.coOwners = shown.coOwners.filter(other => !pending.unlinked!.includes(other.id))
  }
  if (shown.role === 'buyer' && pending.notesGone?.length) {
    shown.notes = shown.notes.filter(note => !pending.notesGone!.includes(note.id))
  }
  return shown
}

/**
 * The list as the page shows it: `view` as the server sent it, with `pending` laid over it. With
 * nothing pending it is `view` itself. A wish nothing is pending for stays the same object, and
 * with `cache` so does one whose pending change is the same as the last time: a row then doesn't
 * take a change elsewhere on the list for a new wish.
 */
export function overlayList(
  view: ListView,
  pending: ListPending,
  cache?: WeakMap<WishView, { key: string, shown: WishView }>,
): ListView {
  const wishes = pending.wishes ?? new Map<number, WishPending>()
  const sections = pending.sections ?? new Map<number, SectionPending>()
  const ownersGone = pending.ownersGone ?? []
  if (!has(pending, 'title') && !has(pending, 'note') && !ownersGone.length && !wishes.size && !sections.size
    && !pending.messagesGone?.length && !pending.threadsGone?.length) return view

  const shown: ListView = { ...view }
  if (has(pending, 'title')) shown.title = pending.title!
  if (has(pending, 'note')) shown.note = pending.note!

  if (ownersGone.length && view.coOwners) {
    let owners = view.owners
    let coOwners = view.coOwners
    for (const id of ownersGone) {
      const at = coOwners.findIndex(owner => owner.id === id)
      if (at === -1) continue
      // The list's owners in the order they joined, the viewer among them, and before anyone
      // they may remove: the co-owner at `at` is the name one further on.
      owners = withoutName(owners, coOwners[at]!.name, at + 1)
      coOwners = coOwners.filter(owner => owner.id !== id)
    }
    shown.owners = owners
    shown.coOwners = coOwners
  }

  const goneSections = new Set([...sections].filter(([, change]) => change.gone).map(([id]) => id))
  if (sections.size) {
    shown.sections = view.sections.flatMap((section): ListSection[] => {
      const change = sections.get(section.id)
      if (!change) return [section]
      if (change.gone) return []
      if (!has(change, 'title') && !has(change, 'folded')) return [section]
      return [{ ...section, ...(has(change, 'title') && { title: change.title! }), ...(has(change, 'folded') && { folded: change.folded! }) }]
    })
  }

  if (wishes.size || goneSections.size) {
    // A deleted group's wishes are without a group. The server moves them to the bottom of the
    // list, in the order they had, so they come after every other wish here too.
    const loosened: WishView[] = []
    shown.wishes = view.wishes.flatMap((wish): WishView[] => {
      const change = wishes.get(wish.id)
      if (change?.gone) return []
      const loose = wish.section !== null && goneSections.has(wish.section)
      if (!change && !loose) return [wish]
      const key = JSON.stringify([change ?? {}, loose])
      const cached = cache?.get(wish)
      let next = cached?.key === key ? cached.shown : undefined
      if (!next) {
        next = overlayWish(wish, change ?? {})
        if (loose) next.section = null
        cache?.set(wish, { key, shown: next })
      }
      if (loose) {
        loosened.push(next)
        return []
      }
      return [next]
    })
    shown.wishes.push(...loosened)
  }

  const messagesGone = pending.messagesGone ?? []
  const threadsGone = pending.threadsGone ?? []
  if (view.threads && (messagesGone.length || threadsGone.length)) {
    // A conversation whose last message goes is gone, as the server has it.
    shown.threads = view.threads.flatMap((thread) => {
      if (threadsGone.includes(thread.id)) return []
      if (!thread.messages.some(message => messagesGone.includes(message.id))) return [thread]
      const messages = thread.messages.filter(message => !messagesGone.includes(message.id))
      return messages.length ? [{ ...thread, messages }] : []
    })
  }
  return shown
}

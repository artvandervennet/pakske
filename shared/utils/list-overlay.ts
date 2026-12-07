import type { BuyerWish, ListSection, ListThread, ListView, ThreadMessage, WishView } from '../schemas/list'

// A list's page shows what its viewer changed before the server has it (useListChanges.ts): the
// list as it came, with what is on its way laid over it. Only what the viewer typed, added or
// took away is laid over. A row it adds is the viewer's own (a wish or a group of theirs, a note
// or a message they wrote), with what they typed and their own name: nothing here adds a name or
// a number the list didn't have, so the page never shows anyone more than the server sent them.
// A row that was added shows until the list has it, by the id the server gave it. A removal
// leaves a row out rather than taking it off a copy, so a removal that is undone has the row back
// where the list has it.

/** What is on its way for one wish. A field that is there holds the value to show. */
export interface WishPending {
  title?: string
  description?: string | null
  urls?: string[]
  quantity?: number | null
  /** A price the viewer typed, or null for one they took off. */
  price?: WishView['price']
  /** Being deleted from the list. */
  gone?: boolean
  /** Other owners of the wish being unlinked, by id. */
  unlinked?: number[]
  /** The viewer's own notes on it being deleted, by id. */
  notesGone?: string[]
  /** Notes the viewer wrote on it, under the others; on a buyer's row only. */
  notesAdded?: BuyerWish['notes']
  /** Its photo being removed. */
  image?: null
}

/** What is on its way for one group. */
export interface SectionPending {
  title?: string
  folded?: boolean
  gone?: boolean
  /** With `gone`: its wishes go with it, off the list, rather than staying without a group. */
  withWishes?: boolean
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
  /** Wishes the viewer added, each at the bottom of its block, until the list has them. */
  wishesAdded?: WishView[]
  /** Groups the viewer added, after the others, until the list has them. */
  sectionsAdded?: ListSection[]
  /**
   * Messages the viewer wrote, at the end of the conversation `thread`. Someone who doesn't own
   * the list has one conversation at most: theirs, whatever its id, and it starts here (with a
   * local id while the server makes it) when the list has none. An owner never starts one.
   */
  messagesAdded?: { thread: string, message: ThreadMessage }[]
}

const has = <T extends object>(pending: T, key: keyof T) => Object.hasOwn(pending, key)

/**
 * Whether a delete the server answered with "not found" found the wish or the group gone, given
 * the list as it answers now (null when it didn't): the list is still the viewer's own at this
 * address and lacks it. The server says "not found" the same way when the list itself moved to a
 * new link, is no longer theirs or was deleted; that is no delete, so it counts as a refusal.
 */
export function goneFrom(answer: ListView | { movedTo: string } | null, what: { wish?: number, section?: number }): boolean {
  if (!answer || 'movedTo' in answer || !answer.viewerOwnsList || answer.deleted) return false
  if (what.wish !== undefined && answer.wishes.some(wish => wish.id === what.wish)) return false
  if (what.section !== undefined && answer.sections.some(section => section.id === what.section)) return false
  return true
}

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
  if (has(pending, 'price')) shown.price = pending.price!
  if (shown.role === 'owner' && pending.unlinked?.length) {
    let sharedWith = shown.sharedWith
    for (const id of pending.unlinked) {
      const person = shown.coOwners.find(other => other.id === id)
      if (person) sharedWith = withoutName(sharedWith, person.name, sharedWith.indexOf(person.name))
    }
    shown.sharedWith = sharedWith
    shown.coOwners = shown.coOwners.filter(other => !pending.unlinked!.includes(other.id))
  }
  if (has(pending, 'image')) {
    shown.image = null
    shown.imageFromLink = false
  }
  if (shown.role === 'buyer' && pending.notesGone?.length) {
    shown.notes = shown.notes.filter(note => !pending.notesGone!.includes(note.id))
  }
  if (shown.role === 'buyer' && pending.notesAdded?.length) {
    const known = new Set(wish.role === 'buyer' ? wish.notes.map(note => note.id) : [])
    shown.notes = [...shown.notes, ...pending.notesAdded.filter(note => !known.has(note.id) && !pending.notesGone?.includes(note.id))]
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
  // An added row the list has by now is the list's: it shows where the list has it.
  const wishesAdded = (pending.wishesAdded ?? []).filter(wish => !view.wishes.some(other => other.id === wish.id))
  const sectionsAdded = (pending.sectionsAdded ?? []).filter(section => !view.sections.some(other => other.id === section.id))
  const messagesAdded = pending.messagesAdded ?? []
  if (!has(pending, 'title') && !has(pending, 'note') && !ownersGone.length && !wishes.size && !sections.size
    && !pending.messagesGone?.length && !pending.threadsGone?.length
    && !wishesAdded.length && !sectionsAdded.length && !messagesAdded.length) return view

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
  // A group deleted with its wishes: those go too, a wish added into it as well.
  const sectionsWithWishes = new Set([...sections].filter(([, change]) => change.gone && change.withWishes).map(([id]) => id))
  if (sections.size || sectionsAdded.length) {
    shown.sections = [...view.sections, ...sectionsAdded].flatMap((section): ListSection[] => {
      const change = sections.get(section.id)
      if (!change) return [section]
      if (change.gone) return []
      if (!has(change, 'title') && !has(change, 'folded')) return [section]
      return [{ ...section, ...(has(change, 'title') && { title: change.title! }), ...(has(change, 'folded') && { folded: change.folded! }) }]
    })
  }

  if (wishes.size || goneSections.size || wishesAdded.length) {
    // A deleted group's wishes are without a group. The server moves them to the bottom of the
    // list, in the order they had, so they come after every other wish here too. A wish that was
    // added goes to the bottom as well, after those: the server puts it last, in its block.
    const loosened: WishView[] = []
    const lay = (wish: WishView): WishView[] => {
      const change = wishes.get(wish.id)
      if (change?.gone) return []
      if (wish.section !== null && sectionsWithWishes.has(wish.section)) return []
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
    }
    shown.wishes = view.wishes.flatMap(lay)
    shown.wishes.push(...loosened.splice(0), ...wishesAdded.flatMap(lay), ...loosened)
  }

  const messagesGone = pending.messagesGone ?? []
  const threadsGone = pending.threadsGone ?? []
  if (view.threads && (messagesGone.length || threadsGone.length || messagesAdded.length)) {
    // A conversation whose last message goes is gone, as the server has it.
    let threads = view.threads.flatMap((thread): ListThread[] => {
      if (threadsGone.includes(thread.id)) return []
      if (!thread.messages.some(message => messagesGone.includes(message.id))) return [thread]
      const messages = thread.messages.filter(message => !messagesGone.includes(message.id))
      return messages.length ? [{ ...thread, messages }] : []
    })
    for (const { thread, message } of messagesAdded) {
      if (messagesGone.includes(message.id)) continue
      let at = threads.findIndex(other => other.id === thread)
      // Someone who doesn't own the list has one conversation with its owners at most: the one
      // the list has, or one the server just made, which the list doesn't have yet.
      if (at === -1 && !view.viewerOwnsList) {
        if (!threads.length) threads = [{ id: thread, messages: [] }]
        at = 0
      }
      const target = threads[at]
      if (!target || target.messages.some(other => other.id === message.id)) continue
      threads = threads.with(at, { ...target, messages: [...target.messages, message] })
    }
    shown.threads = threads
  }
  return shown
}

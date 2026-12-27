import type { BuyerWish, ListSection, ListThread, ListView, ThreadMessage, WishView } from '../schemas/list'

// Nothing here adds a name or a number the list didn't have, so the page never shows anyone more than the server sent them.

export interface Reworded { id: string, body: string }

export interface WishPending {
  title?: string
  description?: string | null
  urls?: string[]
  quantity?: number | null
  price?: WishView['price']
  gone?: boolean
  unlinked?: number[]
  hideOwners?: boolean
  listsShown?: boolean
  notesGone?: string[]
  notesAdded?: BuyerWish['notes']
  notesEdited?: Reworded[]
  image?: null
}

export interface SectionPending {
  title?: string
  folded?: boolean
  gone?: boolean
  withWishes?: boolean
}

export interface ListPending {
  title?: string
  note?: string | null
  ownersGone?: number[]
  wishes?: ReadonlyMap<number, WishPending>
  sections?: ReadonlyMap<number, SectionPending>
  messagesGone?: string[]
  threadsGone?: string[]
  wishesAdded?: WishView[]
  sectionsAdded?: ListSection[]
  messagesAdded?: { thread: string, message: ThreadMessage }[]
  messagesEdited?: Reworded[]
}

const has = <T extends object>(pending: T, key: keyof T) => Object.hasOwn(pending, key)

/** The server also says "not found" when the list moved, is no longer theirs or was deleted: that is no delete, so it counts as a refusal. */
export function goneFrom(answer: ListView | { movedTo: string } | null, what: { wish?: number, section?: number }): boolean {
  if (!answer || 'movedTo' in answer || !answer.viewerOwnsList || answer.deleted) return false
  if (what.wish !== undefined && answer.wishes.some(wish => wish.id === what.wish)) return false
  if (what.section !== undefined && answer.sections.some(section => section.id === what.section)) return false
  return true
}

function withoutName(names: string[], name: string, at: number): string[] {
  const index = names[at] === name ? at : names.lastIndexOf(name)
  return index === -1 ? names : names.filter((_, other) => other !== index)
}

/** Marked edited only when the words differ, as the server does. */
function reword<T extends { id: string, body: string, edited: boolean }>(row: T, edits: Reworded[]): T {
  const edit = edits.findLast(one => one.id === row.id)
  return edit && edit.body !== row.body ? { ...row, body: edit.body, edited: true } : row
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
  if (shown.role === 'owner' && has(pending, 'hideOwners')) shown.hideOwners = pending.hideOwners!
  if (shown.role === 'owner' && has(pending, 'listsShown')) {
    shown.listsShown = pending.listsShown!
    shown.alsoOn = pending.listsShown ? shown.otherLists.map(list => list.title) : []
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
  if (shown.role === 'buyer' && pending.notesEdited?.length) {
    shown.notes = shown.notes.map(note => reword(note, pending.notesEdited!))
  }
  return shown
}

export function overlayList(
  view: ListView,
  pending: ListPending,
  cache?: WeakMap<WishView, { key: string, shown: WishView }>,
): ListView {
  const wishes = pending.wishes ?? new Map<number, WishPending>()
  const sections = pending.sections ?? new Map<number, SectionPending>()
  const ownersGone = pending.ownersGone ?? []
  const wishesAdded = (pending.wishesAdded ?? []).filter(wish => !view.wishes.some(other => other.id === wish.id))
  const sectionsAdded = (pending.sectionsAdded ?? []).filter(section => !view.sections.some(other => other.id === section.id))
  const messagesAdded = pending.messagesAdded ?? []
  const messagesEdited = pending.messagesEdited ?? []
  if (!has(pending, 'title') && !has(pending, 'note') && !ownersGone.length && !wishes.size && !sections.size
    && !pending.messagesGone?.length && !pending.threadsGone?.length
    && !wishesAdded.length && !sectionsAdded.length && !messagesAdded.length && !messagesEdited.length) return view

  const shown: ListView = { ...view }
  if (has(pending, 'title')) shown.title = pending.title!
  if (has(pending, 'note')) shown.note = pending.note!

  if (ownersGone.length && view.coOwners) {
    let owners = view.owners
    let coOwners = view.coOwners
    for (const id of ownersGone) {
      const at = coOwners.findIndex(owner => owner.id === id)
      if (at === -1) continue
      // `owners` has the viewer before anyone they may remove: the co-owner at `at` is the name one further on.
      owners = withoutName(owners, coOwners[at]!.name, at + 1)
      coOwners = coOwners.filter(owner => owner.id !== id)
    }
    shown.owners = owners
    shown.coOwners = coOwners
  }

  const goneSections = new Set([...sections].filter(([, change]) => change.gone).map(([id]) => id))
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
    // The server moves a deleted group's wishes to the bottom, in their order, and puts an added wish after those.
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
  if (view.threads && (messagesGone.length || threadsGone.length || messagesAdded.length || messagesEdited.length)) {
    let threads = view.threads.flatMap((thread): ListThread[] => {
      if (threadsGone.includes(thread.id)) return []
      if (!thread.messages.some(message => messagesGone.includes(message.id))) return [thread]
      const messages = thread.messages.filter(message => !messagesGone.includes(message.id))
      return messages.length ? [{ ...thread, messages }] : []
    })
    for (const { thread, message } of messagesAdded) {
      if (messagesGone.includes(message.id)) continue
      let at = threads.findIndex(other => other.id === thread)
      if (at === -1 && !view.viewerOwnsList) {
        if (!threads.length) threads = [{ id: thread, messages: [] }]
        at = 0
      }
      const target = threads[at]
      if (!target || target.messages.some(other => other.id === message.id)) continue
      threads = threads.with(at, { ...target, messages: [...target.messages, message] })
    }
    if (messagesEdited.length) {
      threads = threads.map((thread) => {
        const messages = thread.messages.map(message => reword(message, messagesEdited))
        return messages.some((message, at) => message !== thread.messages[at]) ? { ...thread, messages } : thread
      })
    }
    shown.threads = threads
  }
  return shown
}

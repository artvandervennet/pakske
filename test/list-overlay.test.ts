import { describe, expect, it } from 'vitest'
import type { BuyerWish, ListView, OwnerWish, WishView } from '../shared/schemas/list'
import { blocksOf } from '../shared/utils/list-layout'
import { goneFrom, overlayList, type WishPending } from '../shared/utils/list-overlay'

const base = {
  title: 'Boek',
  description: null,
  urls: [],
  image: null,
  imageFromLink: false,
  quantity: 1,
  price: null,
  createdAt: '2026-11-17T10:00:00.000Z',
  updatedAt: '2026-11-17T10:00:00.000Z',
}

const owner = (id: number, section: number | null = null, more: Partial<OwnerWish> = {}): OwnerWish =>
  ({ ...base, id, role: 'owner', mine: 0, sharedWith: [], alsoOn: [], section, coOwners: [], alsoElsewhere: false, hideOwners: false, otherLists: [], listsShown: false, ...more })
const buyer = (id: number, more: Partial<BuyerWish> = {}): BuyerWish =>
  ({ ...base, id, role: 'buyer', sharedWith: [], alsoOn: [], section: null, removed: false, bought: 0, mine: 0, purchases: [], notes: [], ...more })

const view = (more: Partial<ListView> = {}): ListView => ({
  token: 'abc',
  title: 'Verjaardag',
  note: 'Graag niets in plastic',
  owners: ['Art', 'Lotte', 'Moeke'],
  viewerOwnsList: true,
  deleted: false,
  old: false,
  sections: [{ id: 10, title: 'Games', folded: false }, { id: 20, title: 'Boeken', folded: true }],
  wishes: [owner(1), owner(2), owner(3, 10), owner(4, 10), owner(5, 20)],
  coOwners: [{ id: 7, name: 'Lotte', canRemove: true }, { id: 8, name: 'Moeke', canRemove: true }],
  ...more,
})

const ids = (list: ListView) => list.wishes.map(wish => wish.id)
const shape = (list: ListView) => blocksOf(list.wishes, list.sections).map(block => [block.section?.id ?? null, block.wishes.map(wish => wish.id)])

describe('whether a delete that found nothing was about the wish or group, not the list', () => {
  it('is done when the list answers as before and the wish or group isn’t on it', () => {
    expect(goneFrom(view(), { wish: 9 })).toBe(true)
    expect(goneFrom(view(), { section: 30 })).toBe(true)
  })

  it('is not when the wish or group is still there', () => {
    expect(goneFrom(view(), { wish: 2 })).toBe(false)
    expect(goneFrom(view(), { section: 10 })).toBe(false)
  })

  it('is not when the list moved to a new link, is no longer the viewer’s, is deleted or didn’t answer', () => {
    expect(goneFrom({ movedTo: 'xyz' }, { wish: 9 })).toBe(false)
    expect(goneFrom(view({ viewerOwnsList: false }), { wish: 9 })).toBe(false)
    expect(goneFrom(view({ deleted: true }), { wish: 9 })).toBe(false)
    expect(goneFrom(null, { wish: 9 })).toBe(false)
  })
})

describe('a list as it shows while changes are on their way', () => {
  it('is the list itself when nothing is on its way', () => {
    const served = view()
    expect(overlayList(served, {})).toBe(served)
    expect(overlayList(served, { wishes: new Map(), sections: new Map(), ownersGone: [] })).toBe(served)
  })

  it('shows the new title and note, also a note that was emptied', () => {
    const shown = overlayList(view(), { title: 'Kerstmis', note: null })
    expect(shown.title).toBe('Kerstmis')
    expect(shown.note).toBeNull()
  })

  it('shows what was typed in a wish, and leaves the other wishes as they came', () => {
    const served = view()
    const shown = overlayList(served, { wishes: new Map([[2, { title: 'Lego', description: null, urls: ['https://a.be'], quantity: null }]]) })
    expect(shown.wishes[1]).toMatchObject({ id: 2, title: 'Lego', description: null, urls: ['https://a.be'], quantity: null })
    expect(shown.wishes[0]).toBe(served.wishes[0])
    expect(shown.wishes[1]!.image).toBeNull()
  })

  it('shows a price that was typed as a typed one, and a price that was taken off as none', () => {
    const fromLink = { cents: 2499, currency: 'EUR', fromLink: true }
    const served = { ...view(), wishes: [owner(1, null, { price: fromLink }), owner(2)] }
    const typed = { cents: 1999, currency: 'EUR', fromLink: false }
    expect(overlayList(served, { wishes: new Map([[1, { price: typed }]]) }).wishes[0]!.price).toEqual(typed)
    expect(overlayList(served, { wishes: new Map([[1, { price: null }]]) }).wishes[0]!.price).toBeNull()
    expect(overlayList(served, { wishes: new Map([[1, { urls: ['https://a.be'] }]]) }).wishes[0]!.price).toEqual(fromLink)
  })

  it('leaves out a wish that is being deleted, and has it back in its place when that is undone', () => {
    const served = view()
    expect(ids(overlayList(served, { wishes: new Map([[3, { gone: true }]]) }))).toEqual([1, 2, 4, 5])
    expect(ids(overlayList(served, { wishes: new Map([[3, {}]]) }))).toEqual([1, 2, 3, 4, 5])
  })

  it('puts a deleted group’s wishes at the end of the wishes without a group, in the order they had', () => {
    const shown = overlayList(view(), { sections: new Map([[10, { gone: true }]]) })
    expect(shown.sections.map(section => section.id)).toEqual([20])
    expect(shape(shown)).toEqual([[null, [1, 2, 3, 4]], [20, [5]]])
    expect(shown.wishes.find(wish => wish.id === 3)!.section).toBeNull()
  })

  it('leaves out a group deleted with its wishes, and its wishes, also one added to it, and nothing else', () => {
    const served = view()
    const shown = overlayList(served, { sections: new Map([[10, { gone: true, withWishes: true }]]), wishesAdded: [owner(-1, 10), owner(-2, 20)] })
    expect(shown.sections.map(section => section.id)).toEqual([20])
    expect(shape(shown)).toEqual([[null, [1, 2]], [20, [5, -2]]])
    expect(shown.wishes[0]).toBe(served.wishes[0])
  })

  it('shows a group’s new name and whether it opens folded', () => {
    const served = view()
    const shown = overlayList(served, { sections: new Map([[20, { title: 'Strips', folded: false }]]) })
    expect(shown.sections[1]).toEqual({ id: 20, title: 'Strips', folded: false })
    expect(shown.sections[0]).toBe(served.sections[0])
  })

  it('takes a co-owner who is being removed off the list’s owners, by their place', () => {
    const shown = overlayList(view({ owners: ['Art', 'Lotte', 'Lotte'], coOwners: [{ id: 7, name: 'Lotte', canRemove: true }, { id: 8, name: 'Lotte', canRemove: true }] }), { ownersGone: [8] })
    expect(shown.coOwners).toEqual([{ id: 7, name: 'Lotte', canRemove: true }])
    expect(shown.owners).toEqual(['Art', 'Lotte'])
  })

  it('takes an unlinked person off the wish’s owners and off the names it is shared with', () => {
    const wish = owner(1, null, { coOwners: [{ id: 9, name: 'Jo', canUnlink: true }, { id: 7, name: 'Lotte', canUnlink: false }], sharedWith: ['Jo'] })
    const shown = overlayList(view({ wishes: [wish] }), { wishes: new Map([[1, { unlinked: [9] }]]) })
    expect(shown.wishes[0]).toMatchObject({ coOwners: [{ id: 7, name: 'Lotte', canUnlink: false }], sharedWith: [] })
  })

  it('leaves out a note of the viewer’s own that is being deleted', () => {
    const notes = [
      { id: 'a', author: 'Jo', body: 'Ik neem de blauwe', createdAt: base.createdAt, mine: false, edited: false },
      { id: 'b', author: 'Art', body: 'Goed', createdAt: base.createdAt, mine: true, edited: false },
    ]
    const shown = overlayList(view({ wishes: [buyer(1, { notes })] }), { wishes: new Map([[1, { notesGone: ['b'] }]]) })
    expect((shown.wishes[0] as BuyerWish).notes.map(note => note.id)).toEqual(['a'])
  })

  it('puts a deleted group’s wishes after every wish without a group, also one added later', () => {
    const served = view({ wishes: [owner(1), owner(3, 10), owner(4, 10), owner(2), owner(5, 20)] })
    const shown = overlayList(served, { sections: new Map([[10, { gone: true }]]) })
    expect(shape(shown)).toEqual([[null, [1, 2, 3, 4]], [20, [5]]])
  })

  it('leaves the names of a buyer’s row alone when an unlink is on its way, and an owner’s notes', () => {
    const notes = [{ id: 'b', author: 'Art', body: 'Goed', createdAt: base.createdAt, mine: true, edited: false }]
    const buyerRow = buyer(1, { notes, sharedWith: ['Jo'] })
    const ownerRow = owner(2, null, { sharedWith: ['Jo'], coOwners: [{ id: 9, name: 'Jo', canUnlink: true }] })
    const shown = overlayList(view({ wishes: [buyerRow, ownerRow] }), { wishes: new Map([[1, { unlinked: [9] }], [2, { notesGone: ['b'] }]]) })
    expect(shown.wishes[0]).toMatchObject({ sharedWith: ['Jo'], notes })
    expect(shown.wishes[1]).toMatchObject({ sharedWith: ['Jo'], coOwners: [{ id: 9, name: 'Jo', canUnlink: true }] })
  })

  it('ignores what is on its way for a wish or a co-owner the list no longer has', () => {
    const served = view()
    const shown = overlayList(served, { wishes: new Map([[99, { title: 'Weg' }]]), ownersGone: [99] })
    expect(ids(shown)).toEqual([1, 2, 3, 4, 5])
    expect(shown.owners).toEqual(served.owners)
    expect(shown.coOwners).toEqual(served.coOwners)
  })

  it('leaves out a message of the viewer’s own that is being deleted, and a conversation that has none left', () => {
    const message = (id: string, mine: boolean) => ({ id, fromOwner: mine, owner: mine ? 'Art' : null, mine, body: 'Hoi', createdAt: base.createdAt, edited: false })
    const threads = [
      { id: 't1', messages: [message('a', false), message('b', true)] },
      { id: 't2', messages: [message('c', true)] },
      { id: 't3', messages: [message('d', false)] },
    ]
    const shown = overlayList(view({ threads }), { messagesGone: ['b', 'c'], threadsGone: ['t3'] })
    expect(shown.threads).toEqual([{ id: 't1', messages: [message('a', false)] }])
    const served = view({ threads })
    expect(overlayList(served, { messagesGone: [], threadsGone: [] }).threads).toBe(threads)
  })

  it('adds a wish the viewer added at the bottom of its block, and a group after the others', () => {
    const added = owner(-1, 10, { title: 'Lego' })
    const loose = owner(-2, null, { title: 'Sokken' })
    const shown = overlayList(view(), { wishesAdded: [added, loose], sectionsAdded: [{ id: -3, title: 'Nieuwe groep', folded: false }] })
    expect(shape(shown)).toEqual([[null, [1, 2, -2]], [10, [3, 4, -1]], [20, [5]], [-3, []]])
  })

  it('adds a row only until the list has it, also a list asked for before it was saved', () => {
    const served = view()
    const shown = overlayList(served, { wishesAdded: [owner(2, null, { title: 'Lego' })], sectionsAdded: [{ id: 10, title: 'Nieuwe groep', folded: false }] })
    expect(ids(shown)).toEqual([1, 2, 3, 4, 5])
    expect(shown.wishes[1]).toBe(served.wishes[1])
    expect(shown.sections).toEqual(served.sections)
  })

  it('lays what is on its way over an added wish and group too', () => {
    const shown = overlayList(view(), {
      wishesAdded: [owner(57, -3)],
      sectionsAdded: [{ id: -3, title: 'Nieuwe groep', folded: false }],
      wishes: new Map([[57, { title: 'Duplo' }]]),
      sections: new Map([[-3, { title: 'Spelletjes' }]]),
    })
    expect(shown.sections.at(-1)).toEqual({ id: -3, title: 'Spelletjes', folded: false })
    expect(shown.wishes.at(-1)).toMatchObject({ id: 57, title: 'Duplo', section: -3 })
    const gone = overlayList(view(), { wishesAdded: [owner(57)], wishes: new Map([[57, { gone: true }]]) })
    expect(ids(gone)).toEqual([1, 2, 3, 4, 5])
  })

  it('adds a note of the viewer’s own under the others, on a buyer’s row only', () => {
    const note = { id: 'tmp-1', author: 'Mama', body: 'Ik neem de blauwe', createdAt: base.createdAt, mine: true, edited: false }
    const earlier = { ...note, id: 'n1', mine: false, author: 'Papa' }
    const shown = overlayList(view({ wishes: [buyer(1, { notes: [earlier] }), owner(2)] }), {
      wishes: new Map([[1, { notesAdded: [note] }], [2, { notesAdded: [note] }]]),
    })
    expect((shown.wishes[0] as BuyerWish).notes).toEqual([earlier, note])
    expect(shown.wishes[1]).not.toHaveProperty('notes')
    const saved = { ...note, id: 'n2' }
    const later = overlayList(view({ wishes: [buyer(1, { notes: [earlier, saved] })] }), { wishes: new Map([[1, { notesAdded: [saved] }]]) })
    expect((later.wishes[0] as BuyerWish).notes).toEqual([earlier, saved])
  })

  it('leaves out a note or a message the viewer wrote and is deleting again', () => {
    const note = { id: 'n2', author: 'Mama', body: 'Ik neem de blauwe', createdAt: base.createdAt, mine: true, edited: false }
    const shown = overlayList(view({ wishes: [buyer(1)] }), { wishes: new Map([[1, { notesAdded: [note], notesGone: ['n2'] }]]) })
    expect((shown.wishes[0] as BuyerWish).notes).toEqual([])
    const message = { id: 'm1', fromOwner: false, owner: null, mine: true, body: 'Hoi', createdAt: base.createdAt, edited: false }
    const own = { id: 't1', messages: [{ ...message, id: 'a' }] }
    const threads = overlayList(view({ viewerOwnsList: false, threads: [own] }), { messagesAdded: [{ thread: 't1', message }], messagesGone: ['m1'] }).threads
    expect(threads).toEqual([own])
  })

  it('shows a note the viewer is editing with its new words, marked edited', () => {
    const notes = [
      { id: 'a', author: 'Jo', body: 'Ik neem de blauwe', createdAt: base.createdAt, mine: false, edited: false },
      { id: 'b', author: 'Art', body: 'Goed', createdAt: base.createdAt, mine: true, edited: false },
    ]
    const served = view({ wishes: [buyer(1, { notes }), owner(2)] })
    const shown = overlayList(served, { wishes: new Map([[1, { notesEdited: [{ id: 'b', body: 'Prima' }] }], [2, { notesEdited: [{ id: 'b', body: 'Prima' }] }]]) })
    expect((shown.wishes[0] as BuyerWish).notes).toEqual([notes[0], { ...notes[1], body: 'Prima', edited: true }])
    expect(shown.wishes[1]).not.toHaveProperty('notes')
    const same = overlayList(served, { wishes: new Map([[1, { notesEdited: [{ id: 'b', body: 'Goed' }] }]]) })
    expect((same.wishes[0] as BuyerWish).notes).toEqual(notes)
  })

  it('edits a note that is still being added, and leaves out one that is being deleted', () => {
    const note = { id: 'tmp-1', author: 'Mama', body: 'Ik neem de blauwe', createdAt: base.createdAt, mine: true, edited: false }
    const shown = overlayList(view({ wishes: [buyer(1)] }), { wishes: new Map([[1, { notesAdded: [note], notesEdited: [{ id: 'tmp-1', body: 'De rode' }] }]]) })
    expect((shown.wishes[0] as BuyerWish).notes).toEqual([{ ...note, body: 'De rode', edited: true }])
    const gone = overlayList(view({ wishes: [buyer(1, { notes: [note] })] }), { wishes: new Map([[1, { notesGone: ['tmp-1'], notesEdited: [{ id: 'tmp-1', body: 'De rode' }] }]]) })
    expect((gone.wishes[0] as BuyerWish).notes).toEqual([])
  })

  it('shows a message the viewer is editing with its new words, one still being sent too', () => {
    const message = (id: string, mine: boolean) => ({ id, fromOwner: false, owner: null, mine, body: 'Hoi', createdAt: base.createdAt, edited: false })
    const threads = [{ id: 't1', messages: [message('a', true), message('b', false)] }]
    const served = view({ viewerOwnsList: false, threads })
    const shown = overlayList(served, { messagesEdited: [{ id: 'a', body: 'Dag' }] })
    expect(shown.threads).toEqual([{ id: 't1', messages: [{ ...message('a', true), body: 'Dag', edited: true }, message('b', false)] }])
    expect(shown.threads![0]!.messages[1]).toBe(threads[0]!.messages[1])
    expect(overlayList(served, { messagesEdited: [{ id: 'a', body: 'Hoi' }] }).threads).toEqual(threads)
    const sending = overlayList(served, { messagesAdded: [{ thread: 't1', message: message('tmp-1', true) }], messagesEdited: [{ id: 'tmp-1', body: 'Dag' }] })
    expect(sending.threads![0]!.messages.at(-1)).toEqual({ ...message('tmp-1', true), body: 'Dag', edited: true })
    expect(overlayList(served, { messagesGone: ['a'], messagesEdited: [{ id: 'a', body: 'Dag' }] }).threads).toEqual([{ id: 't1', messages: [message('b', false)] }])
  })

  it('shows a photo that is being removed as gone, the shop’s cover too', () => {
    const shown = overlayList(view({ wishes: [owner(1, null, { image: '/uploads/a.jpg', imageFromLink: false })] }), { wishes: new Map([[1, { image: null }]]) })
    expect(shown.wishes[0]).toMatchObject({ image: null, imageFromLink: false })
  })

  it('adds a message to its conversation, and starts the viewer’s own when they have none', () => {
    const message = (id: string, mine = true) => ({ id, fromOwner: false, owner: null, mine, body: 'Hoi', createdAt: base.createdAt, edited: false })
    const first = overlayList(view({ viewerOwnsList: false, threads: [] }), { messagesAdded: [{ thread: 'tmp-2', message: message('tmp-1') }] })
    expect(first.threads).toEqual([{ id: 'tmp-2', messages: [message('tmp-1')] }])
    const own = { id: 't1', messages: [message('a')] }
    const joined = overlayList(view({ viewerOwnsList: false, threads: [own] }), { messagesAdded: [{ thread: 'tmp-2', message: message('tmp-1') }] })
    expect(joined.threads).toEqual([{ id: 't1', messages: [message('a'), message('tmp-1')] }])
    const made = overlayList(view({ viewerOwnsList: false, threads: [] }), { messagesAdded: [{ thread: 't9', message: message('m1') }] })
    expect(made.threads).toEqual([{ id: 't9', messages: [message('m1')] }])
    const threads = [{ id: 't1', messages: [message('a', false)] }, { id: 't2', messages: [message('b', false)] }]
    const answered = overlayList(view({ threads }), { messagesAdded: [{ thread: 't2', message: message('c') }, { thread: 'tmp-5', message: message('d') }] })
    expect(answered.threads).toEqual([threads[0], { id: 't2', messages: [message('b', false), message('c')] }])
    const saved = overlayList(view({ threads }), { messagesAdded: [{ thread: 't1', message: message('a') }] })
    expect(saved.threads).toEqual(threads)
  })

  it('keeps the same object for a changed wish while what is on its way stays the same', () => {
    const served = view()
    const cache = new WeakMap<WishView, { key: string, shown: WishView }>()
    const pending = (): WishPending => ({ title: 'Lego' })
    const first = overlayList(served, { wishes: new Map([[2, pending()]]) }, cache)
    const second = overlayList(served, { wishes: new Map([[2, pending()]]), title: 'Kerstmis' }, cache)
    expect(second.wishes[1]).toBe(first.wishes[1])
    const third = overlayList(served, { wishes: new Map([[2, { title: 'Duplo' }]]) }, cache)
    expect(third.wishes[1]).not.toBe(first.wishes[1])
  })
})

describe('the switches for who sees a link', () => {
  const linked = { hideOwners: false, listsShown: true, alsoOn: ['Sint'], otherLists: [{ token: 'b', title: 'Sint' }], sharedWith: ['Lotte'] }

  it('show at once on the wish\'s own row', () => {
    const served = view({ wishes: [owner(1, null, linked)] })
    const off = overlayList(served, { wishes: new Map([[1, { hideOwners: true, listsShown: false }]]) })
    expect(off.wishes[0]).toMatchObject({ hideOwners: true, listsShown: false, alsoOn: [], sharedWith: ['Lotte'] })
    const on = overlayList(off, { wishes: new Map([[1, { hideOwners: false, listsShown: true }]]) })
    expect(on.wishes[0]).toMatchObject(linked)
  })
})

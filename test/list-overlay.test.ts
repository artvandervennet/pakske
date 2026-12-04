import { describe, expect, it } from 'vitest'
import type { BuyerWish, ListView, OwnerWish, WishView } from '../shared/schemas/list'
import { blocksOf } from '../shared/utils/list-layout'
import { overlayList, type WishPending } from '../shared/utils/list-overlay'

const base = {
  title: 'Boek',
  description: null,
  urls: [],
  image: null,
  imageFromLink: false,
  quantity: 1,
  createdAt: '2026-11-17T10:00:00.000Z',
  updatedAt: '2026-11-17T10:00:00.000Z',
}

const owner = (id: number, section: number | null = null, more: Partial<OwnerWish> = {}): OwnerWish =>
  ({ ...base, id, role: 'owner', mine: 0, sharedWith: [], section, coOwners: [], alsoElsewhere: false, ...more })
const buyer = (id: number, more: Partial<BuyerWish> = {}): BuyerWish =>
  ({ ...base, id, role: 'buyer', sharedWith: [], section: null, removed: false, bought: 0, mine: 0, purchases: [], notes: [], ...more })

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
    // What the server fetches from a link, its cover, comes with the next list.
    expect(shown.wishes[1]!.image).toBeNull()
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
      { id: 'a', author: 'Jo', body: 'Ik neem de blauwe', createdAt: base.createdAt, mine: false },
      { id: 'b', author: 'Art', body: 'Goed', createdAt: base.createdAt, mine: true },
    ]
    const shown = overlayList(view({ wishes: [buyer(1, { notes })] }), { wishes: new Map([[1, { notesGone: ['b'] }]]) })
    expect((shown.wishes[0] as BuyerWish).notes.map(note => note.id)).toEqual(['a'])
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

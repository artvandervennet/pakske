import { describe, expect, it } from 'vitest'
import type { ListSection, WishView } from '../shared/schemas/list'
import { blocksOf } from '../shared/utils/list-layout'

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

const owner = (id: number, section: number | null = null): WishView =>
  ({ ...base, id, role: 'owner', mine: 0, sharedWith: [], section, coOwners: [], alsoElsewhere: false })
const buyer = (id: number, section: number | null, removed: boolean): WishView =>
  ({ ...base, id, role: 'buyer', sharedWith: [], section, removed, bought: 1, mine: 0, purchases: [], notes: [] })
const section = (id: number, title = `Groep ${id}`): ListSection => ({ id, title, folded: false })

/** Each block as its group's id (null for the wishes without one) and its wishes' ids. */
const shape = (wishes: WishView[], sections: ListSection[]) =>
  blocksOf(wishes, sections).map(block => [block.section?.id ?? null, block.wishes.map(wish => wish.id)])

describe('the blocks of a list’s page', () => {
  it('puts the wishes without a group first, then each group in the owners’ order', () => {
    const wishes = [owner(1), owner(2, 20), owner(3, 10), owner(4), owner(5, 20)]
    expect(shape(wishes, [section(20), section(10)])).toEqual([[null, [1, 4]], [20, [2, 5]], [10, [3]]])
  })

  it('hands on each group as it came', () => {
    const games = section(10, 'Games')
    expect(blocksOf([owner(1, 10)], [games])[1]!.section).toBe(games)
  })

  it('keeps an empty group, and the block without a group when it is empty', () => {
    const wishes = [owner(1, 10)]
    expect(shape(wishes, [section(10), section(20)])).toEqual([[null, []], [10, [1]], [20, []]])
  })

  it('counts a wish in a group the list doesn’t have as without a group', () => {
    const wishes = [owner(1, 99), owner(2), owner(3, 10)]
    expect(shape(wishes, [section(10)])).toEqual([[null, [1, 2]], [10, [3]]])
  })

  it('puts the wishes that left the list last inside their own block', () => {
    const wishes = [buyer(1, 10, true), buyer(2, 10, false), buyer(3, null, true), buyer(4, null, false), buyer(5, 10, false)]
    expect(shape(wishes, [section(10)])).toEqual([[null, [4, 3]], [10, [2, 5, 1]]])
  })

  it('makes a list without groups one block, in the order of the rows today', () => {
    const wishes = [buyer(1, null, true), buyer(2, null, false), owner(3)]
    expect(shape(wishes, [])).toEqual([[null, [2, 3, 1]]])
  })
})

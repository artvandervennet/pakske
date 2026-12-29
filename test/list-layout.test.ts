import { describe, expect, it } from 'vitest'
import type { ListSection, WishView } from '../shared/schemas/list'
import { blocksInSequence, blocksOf, moveSection, moveWish, orderBody, placeOf, withAside, putWishes, realOrder, sectionDrop, sectionPlaceOf, sectionStep, sequenceOf, wishStep, withGotLast, gotGifts } from '../shared/utils/list-layout'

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
  ({ ...base, id, role: 'owner', mine: 0, got: [], gives: 0, sharedWith: [], alsoOn: [], section, coOwners: [], alsoElsewhere: false, hideOwners: false, otherLists: [], listsShown: false })
const buyer = (id: number, section: number | null, removed: boolean): WishView =>
  ({ ...base, id, role: 'buyer', sharedWith: [], alsoOn: [], section, removed, bought: 1, mine: 0, received: 0, giveOn: null, given: false, purchases: [], notes: [] })
const section = (id: number, title = `Groep ${id}`): ListSection => ({ id, title, folded: false })

const shape = (wishes: WishView[], sections: ListSection[]) =>
  blocksOf(wishes, sections).map(block => [block.section?.id ?? null, block.wishes.map(wish => wish.id)])

describe('what the owner got', () => {
  const blocks = blocksOf([owner(1), owner(2, 10), owner(3)], [section(10)])

  it('stands last in a folded group, in the order of the list, and keeps the group it is in', () => {
    const laid = withGotLast(blocks, id => id < 3, [], 'Gekregen')
    expect(laid.map(block => block.wishes.map(wish => wish.id))).toEqual([[3], [], [1, 2]])
    expect(laid.at(-1)!.section).toMatchObject({ title: 'Gekregen', folded: true })
    expect(laid.at(-1)!.wishes[1]!.section).toBe(10)
  })

  it('has a row for each gift of a wish asked for more than once, while the wish keeps its place', () => {
    const gift = (id: string, quantity: number) => ({ id, title: 'Glas', image: null, from: null, quantity, most: 3, receivedOn: null, useBy: null, used: false, detailed: false })
    const glasses = { ...owner(1), quantity: 3, mine: 2, got: [gift('a', 1), gift('b', 1)] } as WishView
    const single = { ...owner(2), quantity: 1, mine: 1, got: [gift('c', 1)] } as WishView
    const wishes = [glasses, single]
    const gifts = gotGifts(wishes)
    expect(gifts.map(one => one.gift.id)).toEqual(['a', 'b'])
    const partly = withGotLast(blocksOf(wishes, []), id => id === 2, gifts, 'Gekregen')
    expect(partly.map(block => block.wishes.map(wish => wish.id))).toEqual([[1], [2]])
    expect(partly.at(-1)!.got).toBe(gifts)
    const all = withGotLast(blocksOf(wishes, []), () => true, gifts, 'Gekregen')
    expect(all.map(block => block.wishes.map(wish => wish.id))).toEqual([[], [2]])
  })

  it('changes nothing when there is none', () => {
    expect(withGotLast(blocks, () => false, [], 'Gekregen')).toBe(blocks)
  })
})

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

const layout = ['wish-1', 'wish-2', 'wish-3', 'section-10', 'wish-4', 'wish-5', 'section-20', 'section-30', 'wish-6']
const games = section(10, 'Games')
const empty = section(20, 'Leeg')
const books = section(30, 'Books')

describe('the sequence of a list’s page', () => {
  it('is the wishes without a group, then each group’s key followed by its wishes', () => {
    const wishes = [owner(6, 30), owner(1), owner(4, 10), owner(2), owner(5, 10), owner(3)]
    expect(sequenceOf(blocksOf(wishes, [games, empty, books]))).toEqual(layout)
  })

  it('is only the wishes on a list without groups', () => {
    expect(sequenceOf(blocksOf([owner(2), owner(1)], []))).toEqual(['wish-2', 'wish-1'])
  })

  it('lays the page out again from a sequence, a wish in the nearest group before it', () => {
    const wishes = [owner(1), owner(2), owner(3, 10), owner(4, 10)]
    const blocks = blocksInSequence(['wish-3', 'section-20', 'wish-1', 'section-10', 'wish-4', 'wish-2'], wishes, [games, empty])
    expect(blocks.map(block => [block.section?.id ?? null, block.wishes.map(wish => wish.id)])).toEqual([[null, [3]], [20, [1]], [10, [4, 2]]])
    expect(blocks[2]!.section).toBe(games)
  })

  it('lays out what the sequence doesn’t have yet after the rest, as the server keeps it', () => {
    const wishes = [owner(1), owner(2, 10), owner(3), owner(4, 20)]
    const blocks = blocksInSequence(['section-10', 'wish-2', 'wish-1', 'wish-99', 'section-99'], wishes, [games, empty])
    expect(blocks.map(block => [block.section?.id ?? null, block.wishes.map(wish => wish.id)])).toEqual([[null, [3]], [10, [2, 1]], [20, [4]]])
  })

  it('gives a wish under the key of a group that is gone no group', () => {
    const blocks = blocksInSequence(['wish-1', 'section-99', 'wish-2', 'section-10', 'wish-3'], [owner(1), owner(2, 10), owner(3, 10)], [games])
    expect(blocks.map(block => [block.section?.id ?? null, block.wishes.map(wish => wish.id)])).toEqual([[null, [1, 2]], [10, [3]]])
  })
})

describe('moving a wish to a place in the sequence', () => {
  it('counts the place without the wish itself', () => {
    expect(moveWish(layout, 1, 4)).toEqual(['wish-2', 'wish-3', 'section-10', 'wish-4', 'wish-1', 'wish-5', 'section-20', 'section-30', 'wish-6'])
  })

  it('takes the wish out of its group before the first group key', () => {
    expect(moveWish(layout, 5, 1)).toEqual(['wish-1', 'wish-5', 'wish-2', 'wish-3', 'section-10', 'wish-4', 'section-20', 'section-30', 'wish-6'])
  })

  it('puts the wish in an empty group just under its key', () => {
    expect(moveWish(layout, 1, 6)).toEqual(['wish-2', 'wish-3', 'section-10', 'wish-4', 'wish-5', 'section-20', 'wish-1', 'section-30', 'wish-6'])
  })

  it('keeps a place past either end at that end', () => {
    expect(moveWish(layout, 4, 99).at(-1)).toBe('wish-4')
    expect(moveWish(layout, 6, -3)[0]).toBe('wish-6')
  })
})

describe('where a step takes a wish', () => {
  it('moves one place up or down among the wishes of its block', () => {
    expect(wishStep(layout, 2, 'up')!.slice(0, 3)).toEqual(['wish-2', 'wish-1', 'wish-3'])
    expect(wishStep(layout, 4, 'down')!.slice(3, 6)).toEqual(['section-10', 'wish-5', 'wish-4'])
  })

  it('steps up over a heading into the end of the block above', () => {
    expect(wishStep(layout, 4, 'up')).toEqual(['wish-1', 'wish-2', 'wish-3', 'wish-4', 'section-10', 'wish-5', 'section-20', 'section-30', 'wish-6'])
    expect(wishStep(layout, 6, 'up')).toEqual(['wish-1', 'wish-2', 'wish-3', 'section-10', 'wish-4', 'wish-5', 'section-20', 'wish-6', 'section-30'])
  })

  it('steps down under the next heading, into an empty group too', () => {
    expect(wishStep(layout, 3, 'down')).toEqual(['wish-1', 'wish-2', 'section-10', 'wish-3', 'wish-4', 'wish-5', 'section-20', 'section-30', 'wish-6'])
    expect(wishStep(layout, 5, 'down')).toEqual(['wish-1', 'wish-2', 'wish-3', 'section-10', 'wish-4', 'section-20', 'wish-5', 'section-30', 'wish-6'])
  })

  it('goes nowhere up from the very top or down from the very bottom', () => {
    expect(wishStep(layout, 1, 'up')).toBeNull()
    expect(wishStep(layout, 6, 'down')).toBeNull()
  })

  it('takes "to the top" and "to the bottom" to the ends of the wish’s own block', () => {
    expect(wishStep(layout, 5, 'top')).toEqual(['wish-1', 'wish-2', 'wish-3', 'section-10', 'wish-5', 'wish-4', 'section-20', 'section-30', 'wish-6'])
    expect(wishStep(layout, 1, 'bottom')).toEqual(['wish-2', 'wish-3', 'wish-1', 'section-10', 'wish-4', 'wish-5', 'section-20', 'section-30', 'wish-6'])
    expect(wishStep(layout, 4, 'bottom')).toEqual(['wish-1', 'wish-2', 'wish-3', 'section-10', 'wish-5', 'wish-4', 'section-20', 'section-30', 'wish-6'])
  })

  it('is nothing for a wish already at the top or the bottom of its block', () => {
    expect(wishStep(layout, 1, 'top')).toBeNull()
    expect(wishStep(layout, 4, 'top')).toBeNull()
    expect(wishStep(layout, 3, 'bottom')).toBeNull()
    expect(wishStep(layout, 6, 'top')).toBeNull()
    expect(wishStep(layout, 6, 'bottom')).toBeNull()
  })

  it('is nothing for a wish the sequence doesn’t have', () => {
    expect(wishStep(layout, 99, 'down')).toBeNull()
  })

  it('moves along the rows of a list without groups as before', () => {
    expect(wishStep(['wish-1', 'wish-2', 'wish-3'], 3, 'top')).toEqual(['wish-3', 'wish-1', 'wish-2'])
    expect(wishStep(['wish-1', 'wish-2', 'wish-3'], 1, 'down')).toEqual(['wish-2', 'wish-1', 'wish-3'])
  })
})

describe('moving a group', () => {
  it('takes its wishes along, one place up or down among the groups', () => {
    expect(sectionStep(layout, 30, 'up')).toEqual(['wish-1', 'wish-2', 'wish-3', 'section-10', 'wish-4', 'wish-5', 'section-30', 'wish-6', 'section-20'])
    expect(sectionStep(layout, 10, 'down')).toEqual(['wish-1', 'wish-2', 'wish-3', 'section-20', 'section-10', 'wish-4', 'wish-5', 'section-30', 'wish-6'])
  })

  it('goes to the top or the bottom of the groups, under the wishes without a group', () => {
    expect(sectionStep(layout, 30, 'top')).toEqual(['wish-1', 'wish-2', 'wish-3', 'section-30', 'wish-6', 'section-10', 'wish-4', 'wish-5', 'section-20'])
    expect(sectionStep(layout, 10, 'bottom')).toEqual(['wish-1', 'wish-2', 'wish-3', 'section-20', 'section-30', 'wish-6', 'section-10', 'wish-4', 'wish-5'])
  })

  it('moves the groups of a list that has no wishes without a group', () => {
    expect(sectionStep(['section-10', 'wish-4', 'section-30', 'wish-6'], 30, 'up')).toEqual(['section-30', 'wish-6', 'section-10', 'wish-4'])
    expect(sectionStep(['section-10', 'wish-4', 'section-30', 'wish-6'], 10, 'bottom')).toEqual(['section-30', 'wish-6', 'section-10', 'wish-4'])
  })

  it('is nothing when the group is there already', () => {
    expect(sectionStep(layout, 10, 'top')).toBeNull()
    expect(sectionStep(layout, 10, 'up')).toBeNull()
    expect(sectionStep(layout, 30, 'down')).toBeNull()
    expect(sectionStep(layout, 30, 'bottom')).toBeNull()
    expect(sectionStep(layout, 99, 'up')).toBeNull()
  })
})

describe('moving a group to a place among the groups', () => {
  it('counts the place among the other groups, under the wishes without a group', () => {
    expect(moveSection(layout, 10, 2)).toEqual(['wish-1', 'wish-2', 'wish-3', 'section-20', 'section-30', 'wish-6', 'section-10', 'wish-4', 'wish-5'])
    expect(moveSection(layout, 30, 0)).toEqual(['wish-1', 'wish-2', 'wish-3', 'section-30', 'wish-6', 'section-10', 'wish-4', 'wish-5', 'section-20'])
    expect(moveSection(layout, 30, 1)).toEqual(['wish-1', 'wish-2', 'wish-3', 'section-10', 'wish-4', 'wish-5', 'section-30', 'wish-6', 'section-20'])
  })

  it('is nothing at the place the group has already, or for a group the sequence doesn’t have', () => {
    expect(moveSection(layout, 20, 1)).toBeNull()
    expect(moveSection(layout, 99, 0)).toBeNull()
  })

  it('keeps a place past either end at that end', () => {
    expect(moveSection(layout, 10, 9)!.slice(-3)).toEqual(['section-10', 'wish-4', 'wish-5'])
    expect(moveSection(layout, 30, -2)!.slice(3, 5)).toEqual(['section-30', 'wish-6'])
  })

  it('moves a group whose id is still a local one', () => {
    expect(moveSection(['wish-1', 'section-10', 'section--3', 'wish--5'], -3, 0)).toEqual(['wish-1', 'section--3', 'wish--5', 'section-10'])
  })
})

describe('where a dragged group lands', () => {
  const stops = [{ key: 'section-20', top: 100, bottom: 200 }, { key: 'section-30', top: 260, bottom: 400 }]

  it('goes before the first other group whose middle is below the pointer, or after the last', () => {
    expect(sectionDrop(layout, 10, stops, 120)).toEqual({ to: 0, stop: 0 })
    expect(sectionDrop(layout, 10, stops, 160)).toEqual({ to: 1, stop: 1 })
    expect(sectionDrop(layout, 10, stops, 340)).toEqual({ to: 2, stop: 2 })
    expect(sectionDrop(layout, 10, stops, 900)).toEqual({ to: 2, stop: 2 })
  })

  it('counts the place by the groups’ keys, under the wishes without a group', () => {
    const others = [{ key: 'section-10', top: 100, bottom: 200 }, { key: 'section-20', top: 260, bottom: 300 }]
    expect(sectionDrop(layout, 30, others, 50)).toEqual({ to: 0, stop: 0 })
    expect(sectionDrop(layout, 30, others, 170)).toEqual({ to: 1, stop: 1 })
  })

  it('is the place the group has already on either side of it', () => {
    const others = [{ key: 'section-10', top: 100, bottom: 200 }, { key: 'section-30', top: 260, bottom: 400 }]
    expect(sectionDrop(layout, 20, others, 160)).toEqual({ to: 1, stop: 1 })
    expect(sectionDrop(layout, 20, others, 300)).toEqual({ to: 1, stop: 1 })
    expect(moveSection(layout, 20, 1)).toBeNull()
  })

  it('has nowhere else to go when it is the only group', () => {
    expect(sectionDrop(['wish-1', 'section-10', 'wish-2'], 10, [], 500)).toEqual({ to: 0, stop: 0 })
  })

  it('goes nowhere for a group the sequence doesn’t have, or before a stop it doesn’t know', () => {
    expect(sectionDrop(layout, 99, stops, 160).to).toBe(-1)
    expect(sectionDrop(layout, 10, [{ key: 'section-77', top: 100, bottom: 200 }], 50).to).toBe(-1)
  })

  it('moves the group with its wishes and leaves the wishes without a group in front', () => {
    const { to } = sectionDrop(layout, 10, stops, 340)
    expect(moveSection(layout, 10, to)).toEqual(['wish-1', 'wish-2', 'wish-3', 'section-20', 'section-30', 'wish-6', 'section-10', 'wish-4', 'wish-5'])
  })
})

describe('where a group is, for saying it', () => {
  it('is its place among the groups from 1, and how many there are', () => {
    expect(sectionPlaceOf(layout, 20)).toEqual({ n: 2, total: 3 })
  })

  it('is nothing for a group the sequence doesn’t have', () => {
    expect(sectionPlaceOf(layout, 99)).toBeNull()
  })
})

describe('putting several wishes in one block', () => {
  it('puts them at the end of the group in the order they have on screen', () => {
    expect(putWishes(layout, [6, 1, 4], 20)).toEqual(['wish-2', 'wish-3', 'section-10', 'wish-5', 'section-20', 'wish-1', 'wish-4', 'wish-6', 'section-30'])
  })

  it('puts them at the end of the wishes without a group', () => {
    expect(putWishes(layout, [6, 4], null)).toEqual(['wish-1', 'wish-2', 'wish-3', 'wish-4', 'wish-6', 'section-10', 'wish-5', 'section-20', 'section-30'])
  })

  it('moves the wishes already in that group to its end too', () => {
    expect(putWishes(layout, [4], 10)).toEqual(['wish-1', 'wish-2', 'wish-3', 'section-10', 'wish-5', 'wish-4', 'section-20', 'section-30', 'wish-6'])
  })

  it('leaves out ids the sequence doesn’t have', () => {
    expect(putWishes(layout, [99, 6], 30)).toEqual(layout)
  })

  it('puts them at the end on a list without groups', () => {
    expect(putWishes(['wish-1', 'wish-2', 'wish-3'], [2, 1], null)).toEqual(['wish-3', 'wish-1', 'wish-2'])
  })

  it('moves nothing into a group the sequence doesn’t have', () => {
    expect(putWishes(layout, [1, 4], 99)).toEqual(layout)
  })
})

describe('the order a save sends', () => {
  it('is the wishes without a group, then each group with its wishes', () => {
    expect(orderBody(layout)).toEqual({
      wishIds: [1, 2, 3],
      sections: [{ id: 10, wishIds: [4, 5] }, { id: 20, wishIds: [] }, { id: 30, wishIds: [6] }],
    })
  })

  it('has no groups for a list without them', () => {
    expect(orderBody(['wish-2', 'wish-1'])).toEqual({ wishIds: [2, 1], sections: [] })
  })
})

describe('an order with rows added at the press', () => {
  const real = new Map<number, number | null>([[-1, 57], [-2, null], [-3, 12], [-4, null]])
  const current = (id: number) => (real.has(id) ? real.get(id)! : id)

  it('sends the ids the server gave, and leaves out a refused wish, and a refused group with what is in it', () => {
    const body = orderBody(['wish-2', 'wish--1', 'wish--2', 'section-10', 'wish-3', 'section--3', 'wish-4', 'section--4', 'wish-5'])
    expect(realOrder(body, current)).toEqual({
      wishIds: [2, 57],
      sections: [{ id: 10, wishIds: [3] }, { id: 12, wishIds: [4] }],
    })
  })

  it('leaves out an id that has none yet', () => {
    expect(realOrder(orderBody(['wish-1', 'wish--9']), current)).toEqual({ wishIds: [1], sections: [] })
  })
})

describe('where a wish is, for saying it', () => {
  it('names its group, its place in that group and the group’s size', () => {
    expect(placeOf(layout, 5, [games, empty, books])).toEqual({ section: games, n: 2, total: 2 })
  })

  it('has no group for a wish without one', () => {
    expect(placeOf(layout, 3, [games, empty, books])).toEqual({ section: null, n: 3, total: 3 })
  })

  it('is nothing for a wish the sequence doesn’t have', () => {
    expect(placeOf(layout, 99, [games])).toBeNull()
  })
})

describe('withAside', () => {
  it('puts a wish that was left out back at the end of its own group', () => {
    const made = ['wish-1', 'section-10', 'wish-5', 'section-20']
    expect(withAside(made, [{ id: 2, section: null }, { id: 6, section: 10 }, { id: 7, section: 20 }]))
      .toEqual(['wish-1', 'wish-2', 'section-10', 'wish-5', 'wish-6', 'section-20', 'wish-7'])
  })
  it('keeps a wish whose group is gone, among the loose ones, and adds none twice', () => {
    expect(withAside(['wish-1', 'section-10'], [{ id: 2, section: 99 }, { id: 1, section: null }])).toEqual(['wish-1', 'wish-2', 'section-10'])
  })
})

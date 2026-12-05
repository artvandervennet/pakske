import { readFileSync } from 'node:fs'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listSections, listWishes } from '../server/db/schema'
import { exportAccount } from '../server/domain/export'
import { acceptInvite, createInvite, getInviteView } from '../server/domain/invites'
import { getListView, oldLinkView } from '../server/domain/list-view'
import { deleteList, ownedListId, relinkList } from '../server/domain/lists'
import { putOnList } from '../server/domain/placement'
import { setPurchase } from '../server/domain/purchases'
import { addSection, deleteSection, MAX_SECTIONS, updateSection } from '../server/domain/sections'
import { copyWish, linkWish, unlinkOwner } from '../server/domain/sharing'
import { addWish, addWishes, deleteWish, reorderWishes } from '../server/domain/wishes'
import { sectionDeleteInput, wishInput } from '../shared/schemas/input'
import type { ListView } from '../shared/schemas/list'
import { addList, addOwner, addUser, addWishTo, codeOf, makeDb, titles, wishIn } from './helpers'

// A clock that only moves when a test moves it, so the order wishes were made in never depends
// on two of them falling in the same millisecond.
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-01T10:00:00Z'))
})
afterEach(() => vi.useRealTimers())
const later = () => vi.setSystemTime(new Date(Date.now() + 1000))

function setup() {
  const db = makeDb()
  const art = addUser(db, 'art')
  const lot = addUser(db, 'lot')
  const mom = addUser(db, 'mom')
  const A = addList(db, art.id)
  const L = addList(db, lot.id, 'Lijst van Lotte')
  return { db, art, lot, mom, A, L, listId: ownedListId(db, art.id, A) }
}

/** The names of a view's groups, in its order. */
const sectionTitles = (view: ListView | undefined) => view!.sections.map(section => section.title)

/** The section a view gives a wish. */
const sectionIn = (view: ListView | undefined, id: number) => wishIn(view, id)!.section

/** Each row of a view as its title and the name of its group, or null. */
function rows(view: ListView | undefined) {
  return view!.wishes.map(wish => [wish.title, view!.sections.find(section => section.id === wish.section)?.title ?? null])
}

/**
 * A list with two wishes outside any group, and "Games" and "Boeken" with two wishes each. The
 * wishes and the groups are made in another order than the one they are put in, so a test only
 * passes when the order comes from their places and not from when they were made.
 */
function sectioned() {
  const s = setup()
  const { db, art, A } = s
  const made = Object.fromEntries(['G2', 'B2', 'B', 'G1', 'A', 'B1'].map(title => [title, addWishTo(db, art.id, A, title).id]))
  const [a, b, g1, g2, b1, b2] = ['A', 'B', 'G1', 'G2', 'B1', 'B2'].map(title => made[title]) as [number, number, number, number, number, number]
  const books = addSection(db, art.id, A, { title: 'Boeken' })
  const games = addSection(db, art.id, A, { title: 'Games' })
  reorderWishes(db, art.id, A, { wishIds: [a, b], sections: [{ id: games.id, wishIds: [g1, g2] }, { id: books.id, wishIds: [b1, b2] }] })
  return { ...s, a, b, g1, g2, b1, b2, games, books }
}

describe('the groups of a list', () => {
  it('adds a group at the bottom of the groups, open and empty', () => {
    const { db, art, A } = setup()
    const games = addSection(db, art.id, A, { title: 'Games' })
    expect(games).toEqual({ id: expect.any(Number), title: 'Games', folded: false })
    addSection(db, art.id, A, { title: 'Boeken' })
    expect(getListView(db, A, art.id)!.sections).toEqual([
      { id: games.id, title: 'Games', folded: false },
      { id: expect.any(Number), title: 'Boeken', folded: false },
    ])
  })

  it('renames a group and folds it, each change on its own', () => {
    const { db, art, A } = setup()
    const games = addSection(db, art.id, A, { title: 'Games' })
    expect(updateSection(db, art.id, A, games.id, { folded: true })).toEqual({ id: games.id, title: 'Games', folded: true })
    expect(updateSection(db, art.id, A, games.id, { title: 'Spellen' })).toEqual({ id: games.id, title: 'Spellen', folded: true })
    expect(updateSection(db, art.id, A, games.id, { folded: false })).toEqual({ id: games.id, title: 'Spellen', folded: false })
    expect(getListView(db, A, null)!.sections).toEqual([{ id: games.id, title: 'Spellen', folded: false }])
  })

  it('deletes a group', () => {
    const { db, art, A } = setup()
    const games = addSection(db, art.id, A, { title: 'Games' })
    const books = addSection(db, art.id, A, { title: 'Boeken' })
    deleteSection(db, art.id, A, games.id)
    expect(getListView(db, A, art.id)!.sections).toEqual([books])
  })

  it('lets a co-owner of the list manage the groups too', () => {
    const { db, art, lot, A } = setup()
    addOwner(db, A, lot.id)
    const games = addSection(db, lot.id, A, { title: 'Games' })
    updateSection(db, lot.id, A, games.id, { title: 'Spellen', folded: true })
    expect(sectionTitles(getListView(db, A, art.id))).toEqual(['Spellen'])
    deleteSection(db, lot.id, A, games.id)
    expect(sectionTitles(getListView(db, A, art.id))).toEqual([])
  })

  it('is "not found" for someone who doesn\'t own the list, also an owner of a joint wish on it', () => {
    const { db, art, lot, mom, A, L } = setup()
    const game = addWishTo(db, art.id, A, 'Bordspel')
    linkWish(db, lot.id, A, game.id, { list: L })
    const games = addSection(db, art.id, A, { title: 'Games' })
    for (const who of [lot, mom]) {
      expect(codeOf(() => addSection(db, who.id, A, { title: 'Van mij' }))).toBe('not_found')
      expect(codeOf(() => updateSection(db, who.id, A, games.id, { title: 'Van mij' }))).toBe('not_found')
      expect(codeOf(() => deleteSection(db, who.id, A, games.id))).toBe('not_found')
    }
    expect(getListView(db, A, art.id)!.sections).toEqual([games])
  })

  it('is "not found" for a group of another list, also one of the same owner', () => {
    const { db, art, A } = setup()
    const B = addList(db, art.id, 'Verjaardag')
    const elsewhere = addSection(db, art.id, B, { title: 'Games' })
    expect(codeOf(() => updateSection(db, art.id, A, elsewhere.id, { folded: true }))).toBe('not_found')
    expect(codeOf(() => deleteSection(db, art.id, A, elsewhere.id))).toBe('not_found')
    expect(codeOf(() => deleteSection(db, art.id, A, 9999))).toBe('not_found')
    expect(getListView(db, B, art.id)!.sections).toEqual([elsewhere])
  })

  it(`has room for ${MAX_SECTIONS} groups and no more`, () => {
    const { db, art, A } = setup()
    expect(MAX_SECTIONS).toBe(30)
    for (let i = 0; i < MAX_SECTIONS; i++) addSection(db, art.id, A, { title: `Groep ${i}` })
    expect(codeOf(() => addSection(db, art.id, A, { title: 'Een te veel' }))).toBe('section_limit')
    expect(getListView(db, A, art.id)!.sections).toHaveLength(MAX_SECTIONS)
  })
})

describe('the order of a list with groups', () => {
  it('shows the wishes without a group first, then group by group, the same to an owner, a buyer and a visitor', () => {
    const { db, art, mom, A } = sectioned()
    const expected = [['A', null], ['B', null], ['G1', 'Games'], ['G2', 'Games'], ['B1', 'Boeken'], ['B2', 'Boeken']]
    const owner = getListView(db, A, art.id)
    const buyer = getListView(db, A, mom.id)
    const visitor = getListView(db, A, null)
    for (const view of [owner, buyer, visitor]) expect(rows(view)).toEqual(expected)
    expect(buyer!.sections).toEqual(owner!.sections)
    expect(visitor!.sections).toEqual(owner!.sections)
  })

  it('gives each wish the group it is in, for all three roles', () => {
    const { db, art, mom, A, a, g1, b2, games, books } = sectioned()
    for (const viewer of [art.id, mom.id, null]) {
      const view = getListView(db, A, viewer)
      expect(sectionIn(view, a)).toBeNull()
      expect(sectionIn(view, g1)).toBe(games.id)
      expect(sectionIn(view, b2)).toBe(books.id)
    }
    expect(wishIn(getListView(db, A, art.id), g1)).toMatchObject({ role: 'owner' })
    expect(wishIn(getListView(db, A, mom.id), g1)).toMatchObject({ role: 'buyer' })
    expect(wishIn(getListView(db, A, null), g1)).toMatchObject({ role: 'anon' })
  })

  it('shows the wishes of a share link group by group, in the owners’ order', () => {
    const { db, art, lot, A, a, b, g1, g2, b1, b2 } = sectioned()
    const { invite } = createInvite(db, art.id, A, { kind: 'wishes', mode: 'copy', wishIds: [b2, g1, a, b1, g2, b] })
    expect(getInviteView(db, invite, lot.id)!.wishes.map(wish => wish.title)).toEqual(['A', 'B', 'G1', 'G2', 'B1', 'B2'])
  })

  it('writes the groups and the wishes into a copy of the owner’s data in the owners’ order', () => {
    const { db, art } = sectioned()
    const [list] = exportAccount(db, art.id).lists
    expect(list!.groups).toEqual(['Games', 'Boeken'])
    expect(list!.wishes.map(wish => [wish.title, wish.group])).toEqual([['A', null], ['B', null], ['G1', 'Games'], ['G2', 'Games'], ['B1', 'Boeken'], ['B2', 'Boeken']])
  })

  it('puts a wish on two lists in a group on one and in none on the other', () => {
    const { db, art, A, g1, games } = sectioned()
    const B = addList(db, art.id, 'Verjaardag')
    putOnList(db, ownedListId(db, art.id, B), g1)
    expect(sectionIn(getListView(db, A, art.id), g1)).toBe(games.id)
    expect(sectionIn(getListView(db, B, art.id), g1)).toBeNull()
  })
})

describe('a wish that arrives on a list', () => {
  it('has no group when it is added, imported, linked or copied', () => {
    const { db, art, lot, A, L } = setup()
    addSection(db, lot.id, L, { title: 'Games' })
    const added = addWishTo(db, lot.id, L, 'Nieuw')
    const [imported] = addWishes(db, lot.id, L, [{ title: 'Uit de winkel', url: 'https://shop.example/1' }])
    const linked = addWishTo(db, art.id, A, 'Gelinkt')
    const copied = addWishTo(db, art.id, A, 'Gekopieerd')
    // In a group on Art's list, so none of that can follow them to Lotte's.
    const games = addSection(db, art.id, A, { title: 'Games' })
    reorderWishes(db, art.id, A, { wishIds: [], sections: [{ id: games.id, wishIds: [linked.id, copied.id] }] })
    linkWish(db, lot.id, A, linked.id, { list: L })
    const copy = copyWish(db, lot.id, A, copied.id, { list: L })
    const view = getListView(db, L, lot.id)
    for (const id of [added.id, imported!.id, linked.id, copy.wishId]) expect(sectionIn(view, id)).toBeNull()
    expect(sectionIn(getListView(db, A, art.id), linked.id)).toBe(games.id)
  })

  it('has no group when it is taken from a share link, linked or as a copy', () => {
    const { db, art, lot, A, L } = setup()
    const game = addWishTo(db, art.id, A, 'Bordspel')
    const book = addWishTo(db, art.id, A, 'Boek')
    const games = addSection(db, art.id, A, { title: 'Games' })
    reorderWishes(db, art.id, A, { wishIds: [], sections: [{ id: games.id, wishIds: [game.id, book.id] }] })
    addSection(db, lot.id, L, { title: 'Games' })
    for (const [mode, wish] of [['copy', game], ['linked', book]] as const) {
      const { invite } = createInvite(db, art.id, A, { kind: 'wishes', mode, wishIds: [wish.id] })
      acceptInvite(db, lot.id, invite, { list: L })
    }
    const view = getListView(db, L, lot.id)!
    expect(titles(view)).toEqual(['Bordspel', 'Boek'])
    for (const wish of view.wishes) expect(wish.section).toBeNull()
  })

  it('has no group when it comes back to a list where it was in one', () => {
    const { db, art, A, listId, g1 } = sectioned()
    // Also on a second list, so taking it off this one doesn't delete it.
    putOnList(db, ownedListId(db, art.id, addList(db, art.id, 'Verjaardag')), g1)
    deleteWish(db, art.id, A, g1)
    putOnList(db, listId, g1)
    expect(sectionIn(getListView(db, A, art.id), g1)).toBeNull()
    expect(rows(getListView(db, A, art.id)).at(2)).toEqual(['G1', null])
  })

  it('goes into the group an owner adds it to, at its bottom', () => {
    const { db, art, A, games } = sectioned()
    const wish = addWish(db, art.id, A, wishInput.parse({ title: 'G3' }), games.id)
    expect(sectionIn(getListView(db, A, art.id), wish.id)).toBe(games.id)
    expect(titles(getListView(db, A, null))).toEqual(['A', 'B', 'G1', 'G2', 'G3', 'B1', 'B2'])
  })

  it('is still added, without a group, when the group it was meant for is gone or another list\'s', () => {
    const { db, art, A, games } = sectioned()
    const B = addList(db, art.id, 'Verjaardag')
    const elsewhere = addSection(db, art.id, B, { title: 'Daar' })
    deleteSection(db, art.id, A, games.id)
    const gone = addWish(db, art.id, A, wishInput.parse({ title: 'Weg' }), games.id)
    const other = addWish(db, art.id, A, wishInput.parse({ title: 'Ander' }), elsewhere.id)
    const view = getListView(db, A, art.id)
    expect(sectionIn(view, gone.id)).toBeNull()
    expect(sectionIn(view, other.id)).toBeNull()
    expect(titles(view)).toEqual(['A', 'B', 'G1', 'G2', 'Weg', 'Ander', 'B1', 'B2'])
  })

  it('stands in the original\'s group when an unlink leaves a copy', () => {
    const { db, art, lot, A, L } = setup()
    const game = addWishTo(db, art.id, A, 'Bordspel')
    addWishTo(db, lot.id, L, 'L1')
    later()
    linkWish(db, lot.id, A, game.id, { list: L })
    addWishTo(db, lot.id, L, 'L2')
    const games = addSection(db, lot.id, L, { title: 'Games' })
    reorderWishes(db, lot.id, L, { wishIds: [], sections: [{ id: games.id, wishIds: [game.id] }] })
    unlinkOwner(db, art.id, A, game.id, lot.id)
    expect(rows(getListView(db, L, lot.id))).toEqual([['L1', null], ['L2', null], ['Bordspel', 'Games']])
    expect(wishIn(getListView(db, L, lot.id), game.id)).toBeUndefined()
  })
})

describe('deleting a group', () => {
  it('keeps its wishes, at the end of the ones without a group, in their order', () => {
    const { db, art, A, games } = sectioned()
    deleteSection(db, art.id, A, games.id)
    expect(rows(getListView(db, A, art.id))).toEqual([['A', null], ['B', null], ['G1', null], ['G2', null], ['B1', 'Boeken'], ['B2', 'Boeken']])
  })

  it('keeps its wishes when asked to, as it does when nothing is said', () => {
    const { db, art, A, games } = sectioned()
    deleteSection(db, art.id, A, games.id, { withWishes: false })
    expect(rows(getListView(db, A, art.id))).toEqual([['A', null], ['B', null], ['G1', null], ['G2', null], ['B1', 'Boeken'], ['B2', 'Boeken']])
  })

  it('takes its wishes off the list with it when asked to, and leaves the other groups and wishes', () => {
    const { db, art, A, games, books } = sectioned()
    deleteSection(db, art.id, A, games.id, { withWishes: true })
    const view = getListView(db, A, art.id)
    expect(rows(view)).toEqual([['A', null], ['B', null], ['B1', 'Boeken'], ['B2', 'Boeken']])
    expect(view!.sections).toEqual([books])
    expect(titles(getListView(db, A, null))).toEqual(['A', 'B', 'B1', 'B2'])
  })

  it('lets a co-owner of the list delete a group with its wishes', () => {
    const { db, art, lot, A, games } = sectioned()
    addOwner(db, A, lot.id)
    deleteSection(db, lot.id, A, games.id, { withWishes: true })
    expect(titles(getListView(db, A, art.id))).toEqual(['A', 'B', 'B1', 'B2'])
  })

  it('is "not found" with its wishes for someone who doesn\'t own the list, and leaves group and wishes', () => {
    const { db, art, lot, mom, A, L, g1, games } = sectioned()
    linkWish(db, lot.id, A, g1, { list: L })
    for (const who of [lot, mom]) {
      expect(codeOf(() => deleteSection(db, who.id, A, games.id, { withWishes: true }))).toBe('not_found')
    }
    expect(rows(getListView(db, A, art.id))).toContainEqual(['G1', 'Games'])
    expect(rows(getListView(db, A, art.id))).toContainEqual(['G2', 'Games'])
  })

  it('takes a bought wish off the way a delete from edit mode does: its buyer keeps it for a while, unless it is gone for buyers right away', () => {
    const { db, art, mom, A, g1, g2, games } = sectioned()
    setPurchase(db, A, g1, mom.id, 1)
    setPurchase(db, A, g2, mom.id, 1)
    const books = getListView(db, A, art.id)!.sections.find(section => section.title === 'Boeken')!
    deleteSection(db, art.id, A, games.id, { withWishes: true })
    expect(wishIn(getListView(db, A, mom.id), g1)).toMatchObject({ removed: true, section: null })
    expect(wishIn(getListView(db, A, art.id), g1)).toBeUndefined()
    // The same answer whatever was bought: a group without buyers goes the same way.
    expect(codeOf(() => deleteSection(db, art.id, A, books.id, { withWishes: true, clearForBuyers: true }))).toBeUndefined()

    const again = sectioned()
    setPurchase(again.db, again.A, again.g1, again.mom.id, 1)
    deleteSection(again.db, again.art.id, again.A, again.games.id, { withWishes: true, clearForBuyers: true })
    expect(wishIn(getListView(again.db, again.A, again.mom.id), again.g1)).toBeUndefined()
  })

  it('takes a wish that is on another list too off this one only', () => {
    const { db, art, lot, A, L, g1, games } = sectioned()
    linkWish(db, lot.id, A, g1, { list: L })
    deleteSection(db, art.id, A, games.id, { withWishes: true })
    expect(wishIn(getListView(db, A, art.id), g1)).toBeUndefined()
    expect(wishIn(getListView(db, L, lot.id), g1)).toMatchObject({ role: 'owner', title: 'G1' })
  })

  it('refuses a body that says something else', () => {
    expect(sectionDeleteInput.parse({})).toEqual({})
    expect(sectionDeleteInput.parse({ withWishes: true, clearForBuyers: true })).toEqual({ withWishes: true, clearForBuyers: true })
    expect(sectionDeleteInput.safeParse({ withWishes: 'yes' }).success).toBe(false)
    expect(sectionDeleteInput.safeParse({ wishIds: [1] }).success).toBe(false)
  })

  it('leaves a wish taken off the list in its group for the buyer who still sees it, until the group goes', () => {
    const { db, art, mom, A, g1, games } = sectioned()
    setPurchase(db, A, g1, mom.id, 1)
    deleteWish(db, art.id, A, g1)
    expect(wishIn(getListView(db, A, mom.id), g1)).toMatchObject({ removed: true, section: games.id })
    expect(codeOf(() => deleteSection(db, art.id, A, games.id))).toBeUndefined()
    expect(wishIn(getListView(db, A, mom.id), g1)).toMatchObject({ removed: true, section: null })
    const placement = db.select({ sectionId: listWishes.sectionId }).from(listWishes).where(eq(listWishes.wishId, g1)).get()!
    expect(placement.sectionId).toBeNull()
  })

  it('leaves its wishes without a group, the taken-off ones too, when the row goes from the database by itself', () => {
    const { db, art, A, g1, games } = sectioned()
    deleteWish(db, art.id, A, g1)
    expect(codeOf(() => db.delete(listSections).where(eq(listSections.id, games.id)).run())).toBeUndefined()
    const placement = db.select({ sectionId: listWishes.sectionId }).from(listWishes).where(eq(listWishes.wishId, g1)).get()!
    expect(placement.sectionId).toBeNull()
  })
})

describe('reordering a list with groups', () => {
  it('moves wishes between groups and out of them, and orders the groups', () => {
    const { db, art, A, a, b, g1, g2, b1, b2, games, books } = sectioned()
    reorderWishes(db, art.id, A, { wishIds: [g2, a], sections: [{ id: books.id, wishIds: [b2, g1, b1] }, { id: games.id, wishIds: [b] }] })
    expect(rows(getListView(db, A, null))).toEqual([['G2', null], ['A', null], ['B2', 'Boeken'], ['G1', 'Boeken'], ['B1', 'Boeken'], ['B', 'Games']])
    expect(sectionTitles(getListView(db, A, art.id))).toEqual(['Boeken', 'Games'])
  })

  it('keeps a wish left out in its group, after the ones given there, and a group left out after the ones given', () => {
    const { db, art, A, b, g2, b2, games } = sectioned()
    const toys = addSection(db, art.id, A, { title: 'Speelgoed' })
    reorderWishes(db, art.id, A, { wishIds: [b], sections: [{ id: games.id, wishIds: [g2] }, { id: toys.id, wishIds: [b2] }] })
    expect(rows(getListView(db, A, null))).toEqual([['B', null], ['A', null], ['G2', 'Games'], ['G1', 'Games'], ['B2', 'Speelgoed'], ['B1', 'Boeken']])
    expect(sectionTitles(getListView(db, A, art.id))).toEqual(['Games', 'Speelgoed', 'Boeken'])
  })

  it('ignores wish ids that are not on the list now, and a group of another list together with the wishes sent into it', () => {
    const { db, art, mom, A, a, b, g1, g2, b1, b2, books } = sectioned()
    const M = addList(db, mom.id, 'Van mama')
    const m = addWishTo(db, mom.id, M, 'M')
    const theirs = addSection(db, mom.id, M, { title: 'Van mama' })
    deleteWish(db, art.id, A, a)
    reorderWishes(db, art.id, A, {
      wishIds: [m.id, a, b2],
      sections: [{ id: theirs.id, wishIds: [g1, b] }, { id: books.id, wishIds: [b1] }, { id: 9999, wishIds: [g2] }],
    })
    expect(rows(getListView(db, A, null))).toEqual([['B2', null], ['B', null], ['B1', 'Boeken'], ['G1', 'Games'], ['G2', 'Games']])
    expect(sectionTitles(getListView(db, A, art.id))).toEqual(['Boeken', 'Games'])
    expect(rows(getListView(db, M, mom.id))).toEqual([['M', null]])
    expect(getListView(db, M, mom.id)!.sections).toEqual([theirs])
  })

  it('keeps an empty group, and can empty one', () => {
    const { db, art, A, a, b, g1, g2, b1, b2, games, books } = sectioned()
    const toys = addSection(db, art.id, A, { title: 'Speelgoed' })
    reorderWishes(db, art.id, A, { wishIds: [a, b, g1, g2], sections: [{ id: toys.id, wishIds: [] }, { id: games.id, wishIds: [] }, { id: books.id, wishIds: [b1, b2] }] })
    expect(rows(getListView(db, A, null))).toEqual([['A', null], ['B', null], ['G1', null], ['G2', null], ['B1', 'Boeken'], ['B2', 'Boeken']])
    expect(sectionTitles(getListView(db, A, art.id))).toEqual(['Speelgoed', 'Games', 'Boeken'])
  })

  it('puts a wish added after a reorder at the bottom of the wishes without a group', () => {
    const { db, art, A } = sectioned()
    addWishTo(db, art.id, A, 'C')
    expect(rows(getListView(db, A, null)).slice(0, 3)).toEqual([['A', null], ['B', null], ['C', null]])
  })
})

describe('what is left of a list', () => {
  it('sends no groups for a deleted list, to whoever bought from it', () => {
    const { db, art, mom, A, g1 } = sectioned()
    setPurchase(db, A, g1, mom.id, 1)
    deleteList(db, art.id, A)
    const view = getListView(db, A, mom.id)!
    expect(view.sections).toEqual([])
    expect(view.wishes.map(wish => wish.section)).toEqual([null])
  })

  it('sends no groups at an address the list had before', () => {
    const { db, art, mom, A, g1 } = sectioned()
    setPurchase(db, A, g1, mom.id, 1)
    relinkList(db, art.id, A)
    const view = oldLinkView(db, A, mom.id) as ListView
    expect(view.sections).toEqual([])
    expect(view.wishes.map(wish => wish.section)).toEqual([null])
  })
})

it('never reads what buyers did', () => {
  expect(readFileSync('server/domain/sections.ts', 'utf8')).not.toMatch(/purchases|notes/i)
})

import { readFileSync } from 'node:fs'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { friendships, purchases, received } from '../server/db/schema'
import { exportAccount } from '../server/domain/export'
import { giverNames } from '../server/domain/friends'
import { getListFeed } from '../server/domain/list-feed'
import { getListView } from '../server/domain/list-view'
import { deliverGifts, listGiven, markReceived, removePurchase, setPurchase } from '../server/domain/purchases'
import { purge } from '../server/domain/purge'
import { addReceived, changeReceived, deleteOneReceived, deleteReceived, listReceived, receivedNames } from '../server/domain/received'
import { linkWish } from '../server/domain/sharing'
import { deleteUser } from '../server/domain/users'
import { rememberList } from '../server/domain/visits'
import { deleteWish } from '../server/domain/wishes'
import { purchaseInput, receivedInput, receivedPatchInput } from '../shared/schemas/input'
import { dayOf, daysUntil, isDay } from '../shared/utils/day'
import { byYear, deadlinesOf, GIFT_NOTE_MAX, urgencyOf } from '../shared/utils/deadlines'
import type { ReceivedGift } from '../shared/schemas/list'
import { addList, addUser, addWishTo, codeOf, makeDb, wishIn } from './helpers'
import type { WishView } from '../shared/schemas/list'
import { isAllGot } from '../shared/utils/wish-tick'

const DAY = 24 * 60 * 60 * 1000
const START = new Date('2026-12-20T10:00:00Z')
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(START)
})
afterEach(() => vi.useRealTimers())
const goTo = (day: string) => vi.setSystemTime(new Date(`${day}T10:00:00Z`))

function setup(quantity: number | null = 1) {
  const db = makeDb()
  const art = addUser(db, 'art')
  const mom = addUser(db, 'mom')
  const sis = addUser(db, 'sis')
  const token = addList(db, art.id)
  const wish = addWishTo(db, art.id, token, 'Cadeaubon', quantity)
  const got = (userId = art.id) => listReceived(db, userId).map(({ from, quantity, receivedOn }) => [from, quantity, receivedOn])
  const give = (who: { id: number }, count = 1, giveOn?: string | null, anonymous?: boolean) => setPurchase(db, token, wish.id, who.id, count, anonymous, giveOn)
  const check = (count: number, who = art) => markReceived(db, token, wish.id, who.id, count)
  return { db, art, mom, sis, token, wish, got, give, check }
}

describe('checking off a wish of your own', () => {
  it('saves the day, and leaves open who it was from when nobody ticked it', () => {
    const { got, check } = setup()
    check(1)
    expect(got()).toEqual([[null, 1, '2026-12-20']])
  })

  it('fills in who ticked it', () => {
    const { got, give, check, mom } = setup()
    give(mom)
    check(1)
    expect(got()).toEqual([['Mom', 1, '2026-12-20']])
  })

  it('goes again, and names the same person when it is checked again', () => {
    const { got, give, check, mom } = setup()
    give(mom)
    for (const _ of [1, 2]) {
      check(0)
      expect(got()).toEqual([])
      check(1)
      expect(got()).toEqual([['Mom', 1, '2026-12-20']])
    }
  })

  it('names a giver on their day itself', () => {
    const { got, give, check, mom } = setup()
    give(mom, 1, '2026-12-20')
    check(1)
    expect(got()).toEqual([['Mom', 1, '2026-12-20']])
  })

  it('never fills in who gave a wish asked for more than once or without a limit', () => {
    for (const asked of [2, null]) {
      const { got, give, check, mom } = setup(asked)
      give(mom, 2)
      check(1)
      expect(got()).toEqual([[null, 1, '2026-12-20']])
      check(2)
      expect(got()).toEqual([[null, 1, '2026-12-20'], [null, 1, '2026-12-20']])
    }
  })

  it('goes no further than what was asked for, whatever buyers did', () => {
    for (const buys of [false, true]) {
      const { got, give, check, mom } = setup(2)
      if (buys) give(mom, 2, null, true)
      expect(codeOf(() => check(3))).toBe('quantity_exceeded')
      expect(got()).toEqual([])
    }
  })

  it('counts a day changed by hand as something a new check would not bring back', () => {
    const { db, art, check } = setup()
    check(1)
    expect(listReceived(db, art.id)[0]!.detailed).toBe(false)
    changeReceived(db, art.id, listReceived(db, art.id)[0]!.id, { receivedOn: '2026-12-06' })
    expect(listReceived(db, art.id)[0]!.detailed).toBe(true)
  })

  it('takes the newest off first', () => {
    const { got, check } = setup(3)
    check(2)
    goTo('2026-12-25')
    check(3)
    check(1)
    expect(got()).toEqual([[null, 1, '2026-12-20']])
  })

  it('is for the owners of the wish alone', () => {
    const { db, token, wish, mom } = setup()
    expect(codeOf(() => markReceived(db, token, wish.id, mom.id, 1))).toBe('not_found')
  })

  it('takes it off the list for everyone else, whoever ticked it included, and nobody buys it as well', () => {
    const { db, art, token, wish, mom, sis, give, check } = setup()
    const seen = (viewer: { id: number } | null) => wishIn(getListView(db, token, viewer && viewer.id), wish.id)
    give(mom)
    expect(seen(sis)).toBeDefined()
    check(1)
    expect(seen(null)).toBeUndefined()
    expect(seen(sis)).toBeUndefined()
    expect(getListFeed(db, token)!.wishes).toEqual([])
    expect(seen(mom)).toBeUndefined()
    expect(seen(art)).toMatchObject({ role: 'owner', mine: 1 })
    expect(codeOf(() => give(sis))).toBe('quantity_exceeded')
  })

  it('puts it back for others when the check goes', () => {
    const { db, token, wish, sis, check } = setup()
    check(1)
    check(0)
    for (const viewer of [null, sis.id]) expect(wishIn(getListView(db, token, viewer), wish.id)).toMatchObject({ quantity: 1 })
    expect(getListFeed(db, token)!.wishes).toHaveLength(1)
  })

  it('keeps it on the list for others while more of it is wanted', () => {
    const { db, token, wish, sis, check } = setup(3)
    const seen = (viewer: number | null) => wishIn(getListView(db, token, viewer), wish.id)
    check(2)
    expect(seen(null)).toMatchObject({ quantity: 1 })
    expect(seen(sis.id)).toMatchObject({ quantity: 3, received: 2 })
    expect(getListFeed(db, token)!.wishes).toHaveLength(1)
    check(3)
    expect([seen(null), seen(sis.id)]).toEqual([undefined, undefined])
  })

  it('never takes a wish without a limit off the list', () => {
    const { db, token, wish, sis, check } = setup(null)
    check(5)
    for (const viewer of [null, sis.id]) expect(wishIn(getListView(db, token, viewer), wish.id)).toMatchObject({ quantity: null })
  })
})

describe('what goes under "Gekregen" on a list', () => {
  it('is what an owner of the wish got on any list, and nothing for anyone else', () => {
    const wish = (role: 'owner' | 'buyer' | 'anon', more: object) => ({ role, quantity: 1, mine: 0, bought: 0, received: 0, removed: false, ...more }) as unknown as WishView
    expect(isAllGot(wish('owner', { mine: 1 }))).toBe(true)
    expect(isAllGot(wish('owner', { mine: 1, quantity: 2 }))).toBe(false)
    expect(isAllGot(wish('owner', { mine: 5, quantity: null }))).toBe(false)
    expect(isAllGot(wish('buyer', { received: 1, mine: 1 }))).toBe(false)
    expect(isAllGot(wish('buyer', { bought: 1, mine: 1 })), 'ticked is not got').toBe(false)
    expect(isAllGot(wish('anon', { received: 1 }))).toBe(false)
  })
})

describe('how many one person gave', () => {
  const start = (asked: number | null, count: number) => {
    const all = setup(asked)
    all.check(count)
    const gifts = () => listReceived(all.db, all.art.id)
    const change = (id: string, to: Parameters<typeof changeReceived>[3]) => changeReceived(all.db, all.art.id, id, to)
    const counts = () => gifts().map(({ from, quantity, most }) => [from, quantity, most]).sort()
    return { ...all, gifts, change, counts }
  }

  it('is written once for all of them', () => {
    const { gifts, change, counts } = start(2, 2)
    change(gifts()[0]!.id, { from: 'Oma', quantity: 2 })
    expect(counts()).toEqual([['Oma', 2, 2]])
  })

  it('leaves the rest open when it is lowered, and takes it back when it is raised', () => {
    const { gifts, change, counts } = start(3, 3)
    const { id } = gifts()[0]!
    change(id, { from: 'Oma', quantity: 2 })
    expect(counts()).toEqual([[null, 1, 1], ['Oma', 2, 3]])
    expect(gifts().every(gift => gift.from || !gift.detailed)).toBe(true)
    change(id, { quantity: 3 })
    expect(counts()).toEqual([['Oma', 3, 3]])
  })

  it('counts what was not in yet as got, up to what was asked for', () => {
    const { gifts, change, counts, check } = start(3, 1)
    const { id } = gifts()[0]!
    change(id, { from: 'Oma', quantity: 2 })
    check(3)
    change(gifts().find(gift => gift.from === null)!.id, { from: 'An' })
    expect(counts()).toEqual([['An', 1, 1], ['Oma', 2, 2]])
    expect(codeOf(() => change(id, { quantity: 3 }))).toBe('quantity_exceeded')
  })

  it('is one gift when the same person is filled in twice, whatever the capitals', () => {
    const { gifts, change, counts } = start(3, 3)
    change(gifts()[0]!.id, { from: 'Oma', quantity: 2 })
    const { id } = gifts().find(gift => gift.from === null)!
    change(id, { from: 'oma' })
    expect(counts()).toEqual([['oma', 3, 3]])
    expect(gifts()[0]!.id).toBe(id)
  })

  it('stays apart when the day or the last day to use it differs, until those are the same', () => {
    const { gifts, change, counts } = start(2, 2)
    change(gifts()[0]!.id, { from: 'Oma', quantity: 1 })
    const { id } = gifts().find(gift => gift.from === null)!
    change(id, { useBy: '2027-06-01' })
    change(id, { from: 'Oma' })
    expect(counts()).toHaveLength(2)
    change(id, { useBy: null, receivedOn: '2026-12-06' })
    expect(counts()).toHaveLength(2)
    change(id, { receivedOn: '2026-12-20' })
    expect(counts()).toEqual([['Oma', 2, 2]])
  })

  it('is one gift too when their own tick arrives beside what was filled in', () => {
    const { db, art, got, give, check, mom } = setup(3)
    give(mom, 3, '2026-12-20')
    check(3)
    changeReceived(db, art.id, listReceived(db, art.id)[0]!.id, { from: 'Mom', quantity: 1 })
    expect(got()).toHaveLength(3)
    goTo('2026-12-21')
    deliverGifts(db)
    expect(got()).toEqual([['Mom', 3, '2026-12-20']])
  })

  it('is a gift of its own for each one checked off, so taking one off leaves the others', () => {
    for (const asked of [3, null]) {
      const { db, art, token, wish, gifts, counts } = start(asked, 3)
      expect(counts().map(([from, quantity]) => [from, quantity])).toEqual([[null, 1], [null, 1], [null, 1]])
      deleteReceived(db, art.id, gifts()[1]!.id)
      expect(wishIn(getListView(db, token, art.id), wish.id)).toMatchObject({ mine: 2 })
    }
  })

  it('loses one at a time when it is of several, and keeps who gave them', () => {
    const { db, art, mom, gifts, change, counts } = start(3, 3)
    const { id } = gifts()[0]!
    change(id, { from: 'Oma', quantity: 3 })
    expect(codeOf(() => deleteOneReceived(db, mom.id, id))).toBe('not_found')
    deleteOneReceived(db, art.id, id)
    expect(counts()).toEqual([['Oma', 2, 3]])
    deleteOneReceived(db, art.id, id)
    deleteOneReceived(db, art.id, id)
    expect(gifts()).toEqual([])
  })

  it('adds no more than there is room for', () => {
    const { check, gifts } = start(null, 999)
    expect(codeOf(() => check(1001))).toBe('received_limit')
    expect(gifts()).toHaveLength(999)
  })

  it('goes back to the wish when it is taken off, and only that', () => {
    const { db, art, token, wish, gifts, change } = start(3, 3)
    change(gifts()[0]!.id, { from: 'Oma', quantity: 2 })
    deleteReceived(db, art.id, gifts().find(gift => gift.from === 'Oma')!.id)
    expect(wishIn(getListView(db, token, art.id), wish.id)).toMatchObject({ mine: 1, quantity: 3 })
  })

  it('loses what is still open first when the wish is lowered', () => {
    const { gifts, change, counts, check } = start(3, 1)
    change(gifts()[0]!.id, { from: 'Oma' })
    check(2)
    goTo('2026-12-21')
    change(gifts().find(gift => gift.from)!.id, { useBy: '2027-01-01' })
    check(1)
    expect(counts()).toEqual([['Oma', 1, 3]])
  })
})

describe('a day to give it on', () => {
  it('checks it off for the owner once, from the day after', () => {
    const { db, got, give, mom } = setup()
    give(mom, 1, '2026-12-24')
    goTo('2026-12-24')
    deliverGifts(db)
    expect(got()).toEqual([])
    goTo('2026-12-25')
    deliverGifts(db)
    deliverGifts(db)
    expect(got()).toEqual([['Mom', 1, '2026-12-24']])
  })

  it('stays away once the owner took it off', () => {
    const { db, got, give, check, mom } = setup()
    give(mom, 1, '2026-12-20')
    goTo('2026-12-21')
    deliverGifts(db)
    check(0)
    deliverGifts(db)
    expect(got()).toEqual([])
  })

  it('fills in a check that was there, and adds none', () => {
    for (const anonymous of [false, true]) {
      const { db, got, give, check, mom } = setup()
      give(mom, 1, '2026-12-24', anonymous)
      check(1)
      expect(got()).toEqual([[null, 1, '2026-12-20']])
      goTo('2026-12-25')
      deliverGifts(db)
      expect(got()).toEqual([['Mom', 1, '2026-12-20']])
      goTo('2026-12-20')
    }
  })

  it('leaves what the owner wrote about a wish they have', () => {
    const { db, art, got, give, check, mom } = setup()
    check(1)
    changeReceived(db, art.id, listReceived(db, art.id)[0]!.id, { from: 'Oma' })
    db.delete(purchases).run()
    db.insert(purchases).values({ wishId: listWish(db), userId: mom.id, quantity: 1, giveOn: '2026-12-19' }).run()
    deliverGifts(db)
    expect(got()).toEqual([['Oma', 1, '2026-12-20']])
    void give
  })

  it('names givers who gave without their name, each on their own', () => {
    const { db, got, give, mom, sis } = setup(2)
    give(mom, 1, '2026-12-20', true)
    give(sis, 1, '2026-12-20', true)
    goTo('2026-12-21')
    deliverGifts(db)
    expect(got()).toEqual([['Sis', 1, '2026-12-20'], ['Mom', 1, '2026-12-20']])
  })

  it('shows only what is new when someone gives more later', () => {
    const { db, got, give, mom, token, wish } = setup(null)
    give(mom, 1, '2026-12-20')
    goTo('2026-12-21')
    deliverGifts(db)
    give(mom, 3)
    expect(wishIn(getListView(db, token, mom.id), wish.id)).toMatchObject({ giveOn: null, given: false })
    deliverGifts(db)
    expect(got()).toHaveLength(1)
    give(mom, 3, '2026-12-25')
    goTo('2026-12-26')
    deliverGifts(db)
    expect(got()).toEqual([['Mom', 2, '2026-12-25'], ['Mom', 1, '2026-12-20']])
  })

  it('can be changed and taken away until then, and never set in the past', () => {
    const { db, token, wish, give, mom } = setup()
    const day = () => (wishIn(getListView(db, token, mom.id), wish.id) as { giveOn: string | null }).giveOn
    expect(codeOf(() => give(mom, 1, '2026-12-19'))).toBe('validation')
    give(mom, 1, '2026-12-24')
    give(mom, 1)
    expect(day()).toBe('2026-12-24')
    expect(codeOf(() => give(mom, 1, '2026-12-19'))).toBe('validation')
    give(mom, 1, null)
    expect(day()).toBeNull()
  })

  it('reaches every owner of a joint wish, and not the giver when they became one', () => {
    const { db, token, wish, give, got, mom, sis } = setup()
    const theirs = addList(db, sis.id)
    give(mom, 1, '2026-12-20')
    linkWish(db, sis.id, token, wish.id, { list: theirs })
    linkWish(db, mom.id, token, wish.id, { list: addList(db, mom.id) })
    goTo('2026-12-21')
    deliverGifts(db)
    expect(got()).toEqual([['Mom', 1, '2026-12-20']])
    expect(got(sis.id)).toEqual([['Mom', 1, '2026-12-20']])
    expect(got(mom.id)).toEqual([])
  })

  it('shows a joint wish that is in on a list of one\'s own, never on the other owner\'s list', () => {
    const { db, art, token, wish, sis, check } = setup()
    const theirs = addList(db, sis.id)
    linkWish(db, sis.id, token, wish.id, { list: theirs })
    expect(wishIn(getListView(db, token, sis.id), wish.id)).toMatchObject({ role: 'owner', mine: 0 })
    check(1)
    expect(wishIn(getListView(db, token, sis.id), wish.id)).toBeUndefined()
    expect(wishIn(getListView(db, theirs, sis.id), wish.id)).toMatchObject({ role: 'owner', mine: 1 })
    expect(wishIn(getListView(db, theirs, art.id), wish.id)).toBeUndefined()
    expect(wishIn(getListView(db, token, art.id), wish.id)).toMatchObject({ role: 'owner', mine: 1 })
  })

  it('is on the giver\'s own page, and given counts as bought', () => {
    const { db, token, give, mom } = setup()
    rememberList(db, mom.id, token)
    give(mom, 1, '2026-12-24')
    expect(listGiven(db, mom.id)[0]!.wishes).toMatchObject([{ giveOn: '2026-12-24', given: false, inHand: false }])
    goTo('2026-12-25')
    deliverGifts(db)
    expect(listGiven(db, mom.id)[0]!.wishes).toMatchObject([{ giveOn: '2026-12-24', given: true, inHand: true }])
  })

  it('is never told to another buyer', () => {
    const { db, token, wish, give, mom, sis } = setup()
    give(mom, 1, '2026-12-24')
    expect(wishIn(getListView(db, token, sis.id), wish.id)).toMatchObject({ giveOn: null })
    expect(JSON.stringify(getListView(db, token, sis.id))).not.toContain('2026-12-24')
  })
})

function listWish(db: ReturnType<typeof makeDb>): number {
  return db.select({ id: received.wishId }).from(received).get()!.id!
}

describe('what someone got', () => {
  it('stays when the wish is deleted and erased', () => {
    const { db, art, token, wish, check, got } = setup()
    check(1)
    deleteWish(db, art.id, token, wish.id)
    purge(db, new Date(START.getTime() + 31 * DAY))
    expect(got()).toEqual([[null, 1, '2026-12-20']])
    expect(db.select().from(received).get()).toMatchObject({ wishId: null, title: 'Cadeaubon' })
  })

  it('keeps no name of a giver who deleted their account', () => {
    const { db, mom, give, check, got } = setup()
    give(mom)
    check(1)
    deleteUser(db, mom.id)
    expect(got()).toEqual([[null, 1, '2026-12-20']])
  })

  it('goes with the account of whoever got it', () => {
    const { db, art, check } = setup()
    check(1)
    deleteUser(db, art.id)
    expect(db.select().from(received).all()).toEqual([])
  })

  it('takes something that was on no list, and is changed one field at a time', () => {
    const { db, art } = setup()
    const { id } = addReceived(db, art.id, receivedInput.parse({ title: 'Bon Standaard', from: 'Tante An', useBy: '2027-06-30' }))
    changeReceived(db, art.id, id, receivedPatchInput.parse({ receivedOn: '2026-12-06' }))
    changeReceived(db, art.id, id, { used: true })
    expect(listReceived(db, art.id)).toEqual([{
      id, title: 'Bon Standaard', image: null, from: 'Tante An', quantity: 1, most: 1, receivedOn: '2026-12-06', useBy: '2027-06-30', used: true, note: null, detailed: true,
    }])
    expect(receivedNames(db, art.id)).toEqual(['Tante An'])
    changeReceived(db, art.id, id, { used: false, useBy: null, from: null })
    expect(listReceived(db, art.id)).toMatchObject([{ used: false, useBy: null, from: null }])
    expect(exportAccount(db, art.id).received).toMatchObject([{ title: 'Bon Standaard', on: '2026-12-06' }])
  })

  it('offers who gave something before, the latest first, then friends, and each name once', () => {
    const { db, art, mom, sis } = setup()
    for (const from of ['Oma', 'Tante An', 'oma', null]) addReceived(db, art.id, receivedInput.parse({ title: 'Iets', from }))
    db.insert(friendships).values([mom, sis].map(friend => ({ userLow: Math.min(art.id, friend.id), userHigh: Math.max(art.id, friend.id) }))).run()
    expect(giverNames(db, art.id)).toEqual(['oma', 'Tante An', 'Mom', 'Sis'])
    expect(giverNames(db, sis.id)).toEqual(['Art'])
  })

  it('keeps the account behind a name that comes back unchanged', () => {
    const { db, art, mom, give, check } = setup()
    give(mom)
    check(1)
    const { id } = listReceived(db, art.id)[0]!
    changeReceived(db, art.id, id, { from: 'Mom', useBy: '2027-01-01' })
    expect(db.select().from(received).where(eq(received.id, id)).get()).toMatchObject({ fromUserId: mom.id, fromName: null })
  })

  it('is nobody else\'s to read, change or delete', () => {
    const { db, art, mom } = setup()
    const { id } = addReceived(db, art.id, receivedInput.parse({ title: 'Sjaal' }))
    expect(listReceived(db, mom.id)).toEqual([])
    expect(codeOf(() => changeReceived(db, mom.id, id, { used: true }))).toBe('not_found')
    expect(codeOf(() => deleteReceived(db, mom.id, id))).toBe('not_found')
    deleteReceived(db, art.id, id)
    expect(listReceived(db, art.id)).toEqual([])
  })

  it('is kept by a file that reads nothing of what buyers did', () => {
    expect(readFileSync('server/domain/received.ts', 'utf8')).not.toMatch(/purchases|notes/i)
  })
})

describe('a note with what someone got', () => {
  const start = (asked: number | null, count: number) => {
    const all = setup(asked)
    all.check(count)
    const gifts = (who = all.art) => listReceived(all.db, who.id)
    const change = (id: string, to: Parameters<typeof changeReceived>[3], who = all.art) => changeReceived(all.db, who.id, id, to)
    const noted = (who = all.art) => gifts(who).map(({ from, quantity, note }) => [from, quantity, note]).sort()
    return { ...all, gifts, change, noted }
  }

  it('is written with something that was on no list, changed by itself, and in the copy of their data', () => {
    const { db, art } = setup()
    const { id, note } = addReceived(db, art.id, receivedInput.parse({ title: 'Geld', from: 'Oma', note: '  Een fietstas van gekocht.\n' }))
    expect(note).toBe('Een fietstas van gekocht.')
    expect(addReceived(db, art.id, receivedInput.parse({ title: 'Sjaal' })).note).toBeNull()
    changeReceived(db, art.id, id, receivedPatchInput.parse({ useBy: '2027-06-30' }))
    expect(listReceived(db, art.id).find(gift => gift.id === id)).toMatchObject({ note: 'Een fietstas van gekocht.', useBy: '2027-06-30' })
    expect(exportAccount(db, art.id).received.map(gift => gift.note).sort()).toEqual(['Een fietstas van gekocht.', null])
    changeReceived(db, art.id, id, receivedPatchInput.parse({ note: 'En een bel.' }))
    expect(listReceived(db, art.id).find(gift => gift.id === id)).toMatchObject({ note: 'En een bel.', from: 'Oma' })
    changeReceived(db, art.id, id, receivedPatchInput.parse({ note: '   ' }))
    expect(listReceived(db, art.id).find(gift => gift.id === id)!.note).toBeNull()
  })

  it('is no longer than the field for it', () => {
    expect(receivedPatchInput.safeParse({ note: 'x'.repeat(GIFT_NOTE_MAX) }).success).toBe(true)
    expect(receivedPatchInput.safeParse({ note: 'x'.repeat(GIFT_NOTE_MAX + 1) }).success).toBe(false)
    expect(receivedInput.safeParse({ title: 'Geld', note: 'x'.repeat(GIFT_NOTE_MAX + 1) }).success).toBe(false)
  })

  it('makes a gift one that a new check would not bring back, and that no other gift takes in', () => {
    const { gifts, change, noted, check } = start(3, 3)
    const [kept, other] = gifts()
    change(kept!.id, { note: 'De blauwe.' })
    expect(gifts().map(gift => gift.detailed)).toEqual([true, false, false])
    expect(codeOf(() => change(other!.id, { from: 'Oma', quantity: 3 }))).toBe('quantity_exceeded')
    change(other!.id, { from: 'Oma', quantity: 2 })
    expect(noted()).toEqual([[null, 1, 'De blauwe.'], ['Oma', 2, null]])
    change(other!.id, { from: null, quantity: 1 })
    check(1)
    expect(noted()).toEqual([[null, 1, 'De blauwe.']])
  })

  it('goes along when the same person is filled in twice, and keeps gifts apart that each have one', () => {
    const { gifts, change, noted } = start(3, 3)
    const [first, second, third] = gifts().map(gift => gift.id)
    change(first!, { from: 'Oma', note: 'De blauwe.' })
    change(second!, { from: 'Oma' })
    expect(noted()).toEqual([[null, 1, null], ['Oma', 2, 'De blauwe.']])
    change(third!, { note: 'De rode.' })
    change(third!, { from: 'Oma' })
    expect(noted()).toEqual([['Oma', 1, 'De rode.'], ['Oma', 2, 'De blauwe.']])
    change(third!, { note: 'De blauwe.' })
    expect(noted()).toEqual([['Oma', 3, 'De blauwe.']])
  })

  it('stays when a giver\'s day fills in who it was from, on both halves of a gift that is split', () => {
    const { db, gifts, change, noted, give, mom } = start(3, 2)
    const { id } = gifts()[0]!
    change(id, { quantity: 2 })
    change(id, { note: 'De blauwe.' })
    give(mom, 1, '2026-12-20')
    goTo('2026-12-21')
    deliverGifts(db)
    expect(noted()).toEqual([[null, 1, 'De blauwe.'], ['Mom', 1, 'De blauwe.']])
  })

  it('is on the list for whoever got it, and for nobody who gives or visits', () => {
    const { db, art, token, wish, gifts, change, give, mom } = start(3, 1)
    give(mom)
    change(gifts()[0]!.id, { note: 'Fluisterwoord.' })
    expect(wishIn(getListView(db, token, art.id), wish.id)).toMatchObject({ got: [{ note: 'Fluisterwoord.' }] })
    for (const viewer of [mom.id, null]) {
      expect(wishIn(getListView(db, token, viewer), wish.id)).toBeDefined()
      expect(JSON.stringify(getListView(db, token, viewer))).not.toContain('Fluisterwoord')
    }
    expect(JSON.stringify(getListFeed(db, token))).not.toContain('Fluisterwoord')
  })

  it('is the same for the owners of a joint wish, and nobody else\'s', () => {
    const { db, token, wish, gifts, change, noted, mom, sis } = start(1, 0)
    linkWish(db, sis.id, token, wish.id, { list: addList(db, sis.id) })
    markReceived(db, token, wish.id, sis.id, 1)
    change(gifts()[0]!.id, { note: 'Samen een tent van gekocht.' })
    expect(noted(sis)).toEqual([[null, 1, 'Samen een tent van gekocht.']])
    change(gifts(sis)[0]!.id, { note: null }, sis)
    expect(noted()).toEqual([[null, 1, null]])
    expect(gifts(mom)).toEqual([])
  })
})

describe('days', () => {
  it('turn at midnight in Brussels, in winter and in summer', () => {
    expect(dayOf(new Date('2026-12-24T22:59:59Z'))).toBe('2026-12-24')
    expect(dayOf(new Date('2026-12-24T23:00:00Z'))).toBe('2026-12-25')
    expect(dayOf(new Date('2026-07-01T21:59:59Z'))).toBe('2026-07-01')
    expect(dayOf(new Date('2026-07-01T22:00:00Z'))).toBe('2026-07-02')
  })

  it('are real ones', () => {
    for (const day of ['2026-02-30', '2026-13-01', '26-12-24', '2026-12-24T00:00', '']) {
      expect(isDay(day), day).toBe(false)
      expect(purchaseInput.safeParse({ quantity: 1, giveOn: day }).success, day).toBe(false)
    }
    expect(isDay('2028-02-29')).toBe(true)
  })

  it('are counted across the change of the clock', () => {
    expect(daysUntil('2027-03-29', '2027-03-27')).toBe(2)
  })
})

describe('deadlines', () => {
  const gift = (id: string, useBy: string | null, extra: Partial<ReceivedGift> = {}): ReceivedGift =>
    ({ id, title: id, image: null, from: null, quantity: 1, most: 1, receivedOn: null, useBy, used: false, note: null, detailed: true, ...extra })

  it('come soonest first, with what is too late last and without what is used', () => {
    const gifts = [gift('later', '2027-05-01'), gift('expired', '2026-11-01'), gift('today', '2026-12-20'), gift('used', '2026-12-21', { used: true }), gift('none', null), gift('soon', '2027-01-02')]
    expect(deadlinesOf(gifts, '2026-12-20').map(one => one.id)).toEqual(['today', 'soon', 'later', 'expired'])
  })

  it('are close in the last month and closer in the last week', () => {
    expect(['2026-12-19', '2026-12-20', '2026-12-27', '2026-12-28', '2027-01-19', '2027-01-20'].map(day => urgencyOf(day, '2026-12-20')))
      .toEqual(['expired', 'week', 'week', 'month', 'month', 'later'])
  })

  it('leave everything someone got per year, the newest first', () => {
    const gifts = [gift('a', null, { receivedOn: '2025-12-24' }), gift('b', null), gift('c', null, { receivedOn: '2026-01-02' }), gift('d', null, { receivedOn: '2026-12-06' })]
    expect(byYear(gifts).map(({ year, gifts }) => [year, gifts.map(one => one.id)])).toEqual([['2026', ['d', 'c']], ['2025', ['a']], [null, ['b']]])
  })
})

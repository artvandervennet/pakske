import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { notices, purchases, received } from '../server/db/schema'
import { tellBuyers } from '../server/domain/gone-wishes'
import { deleteList, ownedListId, relinkList } from '../server/domain/lists'
import { markReceived, removePurchase, setPurchase } from '../server/domain/purchases'
import { listNotices } from '../server/domain/notices'
import { putOnList } from '../server/domain/placement'
import { changeReceived, deleteReceived, listReceived } from '../server/domain/received'
import { linkWish } from '../server/domain/sharing'
import { undoLink } from '../server/domain/undo'
import { deleteUser } from '../server/domain/users'
import { rememberList } from '../server/domain/visits'
import { deleteWish } from '../server/domain/wishes'
import { noticeLine, noticePath } from '../shared/utils/notice-line'
import { addList, addUser, addWishTo, makeDb } from './helpers'

function setup(quantity: number | null = 1) {
  const db = makeDb()
  const [lotte, mom, sis] = [addUser(db, 'lotte'), addUser(db, 'mom'), addUser(db, 'sis')]
  const kerst = addList(db, lotte.id, 'Kerst')
  const lamp = addWishTo(db, lotte.id, kerst, 'Lamp', quantity)
  for (const user of [mom, sis]) rememberList(db, user.id, kerst)
  const told = (userId: number) => listNotices(db, userId).map(notice => [notice.kind, notice.title, notice.list, notice.token])
  return { db, lotte, mom, sis, kerst, lamp, told }
}

describe('a ticked wish that is taken off the list', () => {
  it('is told once, to whoever ticked it and nobody else', () => {
    const { db, lotte, mom, sis, kerst, lamp, told } = setup()
    setPurchase(db, kerst, lamp.id, mom.id, 1)
    expect(tellBuyers(db)).toBe(0)
    deleteWish(db, lotte.id, kerst, lamp.id)
    expect(tellBuyers(db)).toBe(1)
    expect(tellBuyers(db)).toBe(0)
    expect(told(mom.id)).toEqual([['wish_gone', 'Lamp', 'Kerst', kerst]])
    expect([told(lotte.id), told(sis.id)]).toEqual([[], []])
    const notice = listNotices(db, mom.id)[0]!
    expect(notice).toMatchObject({ actor: '', actorId: 0, picture: null, owners: [lotte.displayName] })
    expect(noticePath(notice)).toBe(`/l/${kerst}#wish-${lamp.id}`)
    expect(noticeLine(notice, (key, values) => `${key} ${values?.actor}`, 'nl')).toBe(`notice.wish_gone ${lotte.displayName}`)
  })

  it('has no link when the owner cleared it for its buyers too', () => {
    const { db, lotte, mom, kerst, lamp, told } = setup()
    setPurchase(db, kerst, lamp.id, mom.id, 1)
    deleteWish(db, lotte.id, kerst, lamp.id, { clearForBuyers: true })
    tellBuyers(db)
    expect(told(mom.id)).toEqual([['wish_gone', 'Lamp', 'Kerst', null]])
  })

  it('counts when the whole list or its owner\'s account goes', () => {
    const one = setup()
    setPurchase(one.db, one.kerst, one.lamp.id, one.mom.id, 1)
    deleteList(one.db, one.lotte.id, one.kerst)
    expect(tellBuyers(one.db)).toBe(1)
    const two = setup()
    setPurchase(two.db, two.kerst, two.lamp.id, two.mom.id, 1)
    deleteUser(two.db, two.lotte.id)
    expect(tellBuyers(two.db)).toBe(1)
    expect(noticeLine(listNotices(two.db, two.mom.id)[0]!, key => key, 'nl')).toBe('notice.wishGoneNobody')
  })

  it('is no news when it was given, when the owner has it, or when another list still has it', () => {
    const given = setup()
    setPurchase(given.db, given.kerst, given.lamp.id, given.mom.id, 1)
    given.db.update(purchases).set({ givenQuantity: 1 }).run()
    deleteWish(given.db, given.lotte.id, given.kerst, given.lamp.id)
    expect(tellBuyers(given.db)).toBe(0)

    const has = setup()
    setPurchase(has.db, has.kerst, has.lamp.id, has.mom.id, 1)
    markReceived(has.db, has.kerst, has.lamp.id, has.lotte.id, 1)
    expect(tellBuyers(has.db)).toBe(0)
    deleteWish(has.db, has.lotte.id, has.kerst, has.lamp.id)
    expect(tellBuyers(has.db)).toBe(0)

    const { db, lotte, mom, kerst, lamp } = setup()
    const jarig = addList(db, lotte.id, 'Verjaardag')
    putOnList(db, ownedListId(db, lotte.id, jarig), lamp.id)
    rememberList(db, mom.id, jarig)
    setPurchase(db, kerst, lamp.id, mom.id, 1)
    deleteWish(db, lotte.id, kerst, lamp.id)
    expect(tellBuyers(db)).toBe(0)
    deleteWish(db, lotte.id, jarig, lamp.id)
    expect(tellBuyers(db)).toBe(1)
  })

  it('goes when the wish is back or no longer ticked, and is news again when it goes again', () => {
    const { db, lotte, mom, kerst, lamp, told } = setup()
    setPurchase(db, kerst, lamp.id, mom.id, 1)
    const jarig = addList(db, lotte.id, 'Verjaardag')
    putOnList(db, ownedListId(db, lotte.id, jarig), lamp.id)
    deleteWish(db, lotte.id, kerst, lamp.id)
    expect(tellBuyers(db)).toBe(1)
    putOnList(db, ownedListId(db, lotte.id, kerst), lamp.id)
    tellBuyers(db)
    expect(told(mom.id)).toEqual([])
    deleteWish(db, lotte.id, kerst, lamp.id)
    expect(tellBuyers(db)).toBe(1)
    removePurchase(db, kerst, lamp.id, mom.id)
    tellBuyers(db)
    expect(told(mom.id)).toEqual([])
  })

  it('never hands out the address of a list that got a new link', () => {
    const { db, lotte, mom, kerst, lamp, told } = setup()
    setPurchase(db, kerst, lamp.id, mom.id, 1)
    deleteWish(db, lotte.id, kerst, lamp.id)
    tellBuyers(db)
    relinkList(db, lotte.id, kerst)
    expect(told(mom.id)).toEqual([['wish_gone', 'Lamp', 'Kerst', null]])
  })
})

describe('what the owners of a linked wish got', () => {
  function linked(quantity: number | null = 1) {
    const world = setup(quantity)
    const { db, sis, kerst, lamp } = world
    const hers = addList(db, sis.id, 'Van zus')
    linkWish(db, sis.id, kerst, lamp.id, { list: hers })
    const got = (userId: number) => listReceived(db, userId).map(({ title, from, quantity, useBy, used }) => ({ title, from, quantity, useBy, used }))
    return { ...world, hers, got }
  }

  it('is checked off, filled in and taken off for both', () => {
    const { db, lotte, sis, hers, lamp, got } = linked()
    markReceived(db, hers, lamp.id, sis.id, 1)
    expect(got(lotte.id)).toHaveLength(1)
    const mine = listReceived(db, lotte.id)[0]!
    changeReceived(db, lotte.id, mine.id, { from: 'Oma', useBy: '2030-05-01', used: true })
    expect(got(sis.id)).toEqual([{ title: 'Lamp', from: 'Oma', quantity: 1, useBy: '2030-05-01', used: true }])
    expect(got(lotte.id)).toEqual(got(sis.id))
    deleteReceived(db, lotte.id, mine.id)
    expect([got(lotte.id), got(sis.id)]).toEqual([[], []])
  })

  it('stays the same with several, one by one and joined', () => {
    const { db, lotte, sis, kerst, hers, lamp, got } = linked(null)
    markReceived(db, kerst, lamp.id, lotte.id, 2)
    markReceived(db, hers, lamp.id, sis.id, 3)
    for (const { id } of listReceived(db, sis.id).slice(0, 2)) changeReceived(db, sis.id, id, { from: 'Oma' })
    expect(got(sis.id).map(gift => [gift.from, gift.quantity]).sort()).toEqual([[null, 1], ['Oma', 2]].sort())
    expect(got(lotte.id)).toEqual(got(sis.id))
  })

  it('is not got by the owner who gave it', () => {
    const world = setup()
    const { db, lotte, sis, kerst, lamp } = world
    setPurchase(db, kerst, lamp.id, sis.id, 1)
    linkWish(db, sis.id, kerst, lamp.id, { list: addList(db, sis.id, 'Van zus') })
    markReceived(db, kerst, lamp.id, lotte.id, 1)
    expect(listReceived(db, lotte.id)).toMatchObject([{ from: sis.displayName }])
    expect(listReceived(db, sis.id)).toEqual([])
  })

  it('shows someone who links a wish nothing of what was got before, and lets them change none of it', () => {
    const { db, lotte, sis, kerst, lamp } = setup(null)
    markReceived(db, kerst, lamp.id, lotte.id, 2)
    const [first, second] = listReceived(db, lotte.id)
    changeReceived(db, lotte.id, first!.id, { from: 'Oma', useBy: '2030-05-01' })
    const hers = addList(db, sis.id, 'Van zus')
    linkWish(db, sis.id, kerst, lamp.id, { list: hers })
    expect(listReceived(db, sis.id)).toEqual([])

    // What they get from here on is both of theirs. The earlier ones stay as they were.
    markReceived(db, hers, lamp.id, sis.id, 1)
    expect(listReceived(db, sis.id)).toHaveLength(1)
    expect(listReceived(db, lotte.id)).toHaveLength(3)
    changeReceived(db, lotte.id, second!.id, { from: 'Opa' })
    expect(listReceived(db, sis.id)).toMatchObject([{ from: null }])
    deleteReceived(db, sis.id, listReceived(db, sis.id)[0]!.id)
    expect(listReceived(db, lotte.id).map(gift => gift.from).sort()).toEqual(['Oma', 'Opa'])

    undoLink(db, lotte.id, kerst, lamp.id, sis.id)
    expect(listReceived(db, sis.id)).toEqual([])
    expect(listReceived(db, lotte.id)).toHaveLength(2)
    expect(db.select().from(notices).where(eq(notices.kind, 'wish_gone')).all()).toEqual([])
    expect(db.select().from(received).all()).toHaveLength(2)
  })
})

import { and, asc, desc, eq, inArray, isNotNull, lt, ne, sql } from 'drizzle-orm'
import type { GivenGroup, GivenWish } from '../../shared/schemas/list'
import { dayOf } from '../../shared/utils/day'
import { keptForBuyers, leftListAt } from '../../shared/utils/kept-for-buyers'
import { leftFor } from '../../shared/utils/wish-tick'
import type { Db } from '../db/client'
import { listOwners, listVisits, lists, listWishes, purchases, users, wishOwners, wishes } from '../db/schema'
import { DomainError } from './errors'
import { shownListIds } from './friends'
import { ownedWishOnList, ownsWish, wishOnList } from './placement'
import { assertReceivedRoom, insertReceived, lowerReceived, receivedCounts, receivedRows, receiveGiven } from './received'
import { drewAnOwnerOf, groupListIds } from './santa'

/**
 * The whole check runs in one synchronous transaction with no `await` in it, so two buyers who
 * click at the same moment are handled one after the other and can't both take the last one.
 *
 * A new purchase for someone whose name the buyer drew in a Secret Santa is without the
 * buyer's name, or the other members who open that list could read the draw from it.
 *
 * `giveOn` is the day the buyer gives it, null for none; left out, it stays as it was. Once the
 * owners were shown the gift the day is fixed, and more of the wish starts without one.
 */
export function setPurchase(db: Db, token: string, wishId: number, userId: number, quantity: number, anonymous?: boolean, giveOn?: string | null, now = new Date()): void {
  if (!Number.isInteger(quantity) || quantity < 1) throw new DomainError('validation')
  const today = dayOf(now)

  db.transaction((tx) => {
    const { wish, live, old } = wishOnList(tx, token, wishId, { old: true })
    const mine = tx.select().from(purchases)
      .where(and(eq(purchases.wishId, wishId), eq(purchases.userId, userId))).get()
    if (old && !mine) throw new DomainError('not_found')

    if (quantity > (mine?.quantity ?? 0)) {
      // Before anything about other purchases is read, so the answer is the same whether or
      // not anyone bought the wish: an owner can't use it to find out.
      if (!live) throw new DomainError('wish_removed')
      // What an owner got goes through `markReceived`, whatever anyone ticked.
      if (ownsWish(tx, wishId, userId)) throw new DomainError('forbidden')
      if (wish.quantity !== null) {
        const { others } = tx
          .select({ others: sql<number>`coalesce(sum(${purchases.quantity}), 0)` })
          .from(purchases)
          .where(and(eq(purchases.wishId, wishId), ne(purchases.userId, userId)))
          .get()!
        const received = receivedCounts(tx, [wishId]).get(wishId) ?? 0
        if (quantity > leftFor(wish.quantity, others, received, mine?.quantity ?? 0)) throw new DomainError('quantity_exceeded')
      }
    }

    if (mine) {
      // Giving more leaves something to buy, so the mark that it is bought goes.
      const inHand = mine.inHand && quantity <= mine.quantity
      const shown = mine.givenQuantity > 0 && quantity <= mine.givenQuantity
      const past = mine.givenQuantity > 0 && quantity > mine.quantity
      const day = shown || giveOn === undefined || giveOn === mine.giveOn ? (past ? null : mine.giveOn) : giveOn
      if (day !== null && day !== mine.giveOn && day < today) throw new DomainError('validation')
      const givenQuantity = Math.min(mine.givenQuantity, quantity)
      tx.update(purchases).set({ quantity, anonymous: anonymous ?? mine.anonymous, inHand, giveOn: day, givenQuantity, updatedAt: new Date() }).where(eq(purchases.id, mine.id)).run()
      return
    }
    if (giveOn && giveOn < today) throw new DomainError('validation')
    const buyer = tx.select({ anonymousDefault: users.anonymousDefault }).from(users).where(eq(users.id, userId)).get()
    const unnamed = anonymous ?? ((buyer?.anonymousDefault ?? false) || drewAnOwnerOf(tx, userId, wishId))
    tx.insert(purchases).values({ wishId, userId, quantity, anonymous: unnamed, giveOn: giveOn ?? null }).run()
  }, { behavior: 'immediate' })
}

/**
 * Through an address the list had before a new link, someone with nothing to remove gets
 * "not found", or they could go on asking which wishes the list has.
 */
export function removePurchase(db: Db, token: string, wishId: number, userId: number): void {
  db.transaction((tx) => {
    const { old } = wishOnList(tx, token, wishId, { old: true })
    const removed = tx.delete(purchases).where(and(eq(purchases.wishId, wishId), eq(purchases.userId, userId)))
      .returning({ id: purchases.id }).get()
    if (old && !removed) throw new DomainError('not_found')
  }, { behavior: 'immediate' })
}

/**
 * The buyer's own mark that they bought what they ticked. It reads and writes their own row
 * only, and leaves `updatedAt` alone: nothing an owner can reach changes with it.
 */
export function setInHand(db: Db, wishId: number, userId: number, inHand: boolean): void {
  const marked = db.update(purchases).set({ inHand })
    .where(and(eq(purchases.wishId, wishId), eq(purchases.userId, userId)))
    .returning({ id: purchases.id }).get()
  if (!marked) throw new DomainError('not_found')
}

/**
 * The one way a tick reaches the owners by itself: the day its buyer chose is over. Only ticks
 * with such a day are read, so any other one changes nothing for anybody. A buyer who gives
 * without their name is not named here either.
 */
export function deliverGifts(db: Db, now = new Date()): void {
  const due = (tx: Db) => tx.select({ purchase: purchases, wish: wishes, name: users.displayName }).from(purchases)
    .innerJoin(wishes, eq(wishes.id, purchases.wishId))
    .innerJoin(users, eq(users.id, purchases.userId))
    .where(and(isNotNull(purchases.giveOn), lt(purchases.giveOn, dayOf(now)), lt(purchases.givenQuantity, purchases.quantity)))
    .orderBy(asc(purchases.giveOn), asc(purchases.id))
    .all()
  if (due(db).length === 0) return
  db.transaction((tx) => {
    for (const { purchase, wish, name } of due(tx)) {
      const owners = tx.select({ userId: wishOwners.userId }).from(wishOwners)
        .where(and(eq(wishOwners.wishId, wish.id), ne(wishOwners.userId, purchase.userId))).all()
      // Off every list it has no owners. If it comes back to one, they see it then.
      if (owners.length === 0) continue
      const giver = purchase.anonymous ? null : { id: purchase.userId, name }
      for (const { userId } of owners) {
        receiveGiven(tx, userId, wish, { giver, quantity: purchase.quantity - purchase.givenQuantity, day: purchase.giveOn! })
      }
      tx.update(purchases).set({ givenQuantity: purchase.quantity, inHand: true }).where(eq(purchases.id, purchase.id)).run()
    }
  }, { behavior: 'immediate' })
}

/**
 * How many of their own wish someone got. It is never refused for what buyers did. Who ticked
 * it is filled in as the giver when that is clear: one buyer, or as many got as all of them
 * give. Someone who gives without their name, or whose day is still to come, is left out of
 * the answer from the start, also from the counting, which then reads as if they had ticked nothing.
 */
export function markReceived(db: Db, token: string, wishId: number, userId: number, quantity: number, now = new Date()): void {
  if (!Number.isInteger(quantity) || quantity < 0) throw new DomainError('validation')
  const today = dayOf(now)
  db.transaction((tx) => {
    const wish = ownedWishOnList(tx, userId, token, wishId)
    const rows = receivedRows(tx, userId, wishId)
    const have = rows.reduce((sum, row) => sum + row.quantity, 0)
    if (quantity <= have) return lowerReceived(tx, rows, have - quantity)
    // The wish's own number and nothing else, so the refusal says nothing about buyers.
    if (wish.quantity !== null && quantity > wish.quantity) throw new DomainError('quantity_exceeded')
    assertReceivedRoom(tx, userId)

    // Presses on the same day are one gift until something is written with it.
    const open = rows.filter(row => row.receivedOn === today && row.fromUserId === null && row.fromName === null && row.useBy === null && row.usedAt === null && !row.byDate)
    const opened = open.reduce((sum, row) => sum + row.quantity, 0)
    lowerReceived(tx, open, opened)
    let left = quantity - have + opened

    const givers = tx.select().from(purchases)
      .where(and(eq(purchases.wishId, wishId), ne(purchases.userId, userId)))
      .orderBy(asc(purchases.createdAt), asc(purchases.id)).all()
      .filter(row => !row.anonymous && (row.giveOn === null || row.giveOn <= today))
      .map(row => ({ ...row, open: row.quantity - rows.reduce((sum, got) => sum + (got.fromUserId === row.userId ? got.quantity : 0), 0) }))
      .filter(row => row.open > 0)
    if (givers.length === 1 || givers.reduce((sum, row) => sum + row.open, 0) <= left) {
      for (const giver of givers) {
        const count = Math.min(giver.open, left)
        insertReceived(tx, { userId, wishId, title: wish.title, quantity: count, receivedOn: today, fromUserId: giver.userId })
        left -= count
      }
    }
    if (left > 0) insertReceived(tx, { userId, wishId, title: wish.title, quantity: left, receivedOn: today })
  }, { behavior: 'immediate' })
}

/** A group of `listGiven`, with the accounts it is for. The ids stay on the server. */
export type GivenTo = GivenGroup & { ids: number[] }

export function listGiven(db: Db, userId: number, now = new Date()): GivenGroup[] {
  return listGivenTo(db, userId, now).map(({ names, wishes }) => ({ names, wishes }))
}

export function listGivenTo(db: Db, userId: number, now = new Date()): GivenTo[] {
  const ticked = db.select({ wish: wishes, mine: purchases.quantity, inHand: purchases.inHand, giveOn: purchases.giveOn, givenQuantity: purchases.givenQuantity, tickedAt: purchases.createdAt, purchaseId: purchases.id })
    .from(purchases)
    .innerJoin(wishes, eq(wishes.id, purchases.wishId))
    .where(eq(purchases.userId, userId))
    .orderBy(desc(purchases.createdAt), desc(purchases.id))
    .all()
  if (ticked.length === 0) return []
  const wishIds = ticked.map(row => row.wish.id)

  const owned = new Set(db.select({ wishId: wishOwners.wishId }).from(wishOwners)
    .where(and(eq(wishOwners.userId, userId), inArray(wishOwners.wishId, wishIds))).all().map(row => row.wishId))
  const ownLists = new Set(db.select({ listId: listOwners.listId }).from(listOwners)
    .where(eq(listOwners.userId, userId)).all().map(row => row.listId))
  const openedAt = new Map(db.select({ listId: listVisits.listId, openedAt: listVisits.openedAt }).from(listVisits)
    .where(eq(listVisits.userId, userId)).all().map(row => [row.listId, row.openedAt.getTime()]))
  for (const listId of [...shownListIds(db, userId), ...groupListIds(db, userId)]) if (!openedAt.has(listId)) openedAt.set(listId, 0)

  const placements = db.select({ wishId: listWishes.wishId, removedAt: listWishes.removedAt, clearedAt: listWishes.clearedAt, list: lists })
    .from(listWishes)
    .innerJoin(lists, eq(lists.id, listWishes.listId))
    .where(inArray(listWishes.wishId, wishIds))
    .all()
    .filter(row => openedAt.has(row.list.id) && !ownLists.has(row.list.id))

  const ownersOf = new Map<number, { id: number, name: string }[]>()
  const listOwnersOf = (listId: number) => {
    if (!ownersOf.has(listId)) {
      ownersOf.set(listId, db.select({ id: users.id, name: users.displayName }).from(listOwners)
        .innerJoin(users, eq(users.id, listOwners.userId))
        .where(eq(listOwners.listId, listId))
        .orderBy(asc(listOwners.addedAt), asc(listOwners.userId))
        .all())
    }
    return ownersOf.get(listId)!
  }

  const groups = new Map<string, GivenTo>()
  for (const { wish, mine, inHand, giveOn, givenQuantity } of ticked) {
    if (owned.has(wish.id)) continue
    const place = placements
      .filter(row => row.wishId === wish.id)
      .map((row) => {
        const leftAt = leftListAt(row.removedAt, wish.deletedAt, row.list.deletedAt)
        return { ...row, live: leftAt === null, kept: leftAt === null || keptForBuyers(leftAt, row.clearedAt, now) }
      })
      .filter(row => row.kept)
      .sort((a, b) => Number(b.live) - Number(a.live) || openedAt.get(b.list.id)! - openedAt.get(a.list.id)! || b.list.id - a.list.id)[0]
    if (!place) continue

    const people = [...listOwnersOf(place.list.id)]
    if (place.live) {
      const others = db.select({ id: users.id, name: users.displayName }).from(wishOwners)
        .innerJoin(users, eq(users.id, wishOwners.userId))
        .where(eq(wishOwners.wishId, wish.id))
        .orderBy(asc(wishOwners.addedAt), asc(wishOwners.userId))
        .all()
      people.push(...others.filter(other => !people.some(person => person.id === other.id)))
    }

    const key = people.map(person => person.id).sort((a, b) => a - b).join(' ')
    if (!groups.has(key)) groups.set(key, { ids: people.map(person => person.id), names: people.map(person => person.name), wishes: [] })
    const row: GivenWish = {
      id: wish.id,
      title: wish.title,
      image: wish.imageFile ? `/uploads/${wish.imageFile}` : null,
      mine,
      inHand,
      giveOn,
      given: givenQuantity >= mine,
      quantity: wish.quantity,
      token: place.list.token,
      listTitle: place.list.title,
      removed: !place.live,
    }
    groups.get(key)!.wishes.push(row)
  }
  return [...groups.values()]
}

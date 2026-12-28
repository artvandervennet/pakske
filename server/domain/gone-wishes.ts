import { and, eq, inArray, isNotNull, or } from 'drizzle-orm'
import { keptForBuyers, leftListAt } from '../../shared/utils/kept-for-buyers'
import type { Db } from '../db/client'
import { listOwners, lists, listWishes, notices, purchases, received, users, wishes, wishOwners } from '../db/schema'
import { listsOnPageOf } from './lists-on-page'

// Someone who ticked a wish is told when it is taken off the list they have it from, or they go
// on buying it. Only they are told: no owner learns that anyone was, or that anyone ticked it.
// It is the one notice about something that went away.

interface Gone { listId: number }

/** 'here' while a list on their page still has the wish, null when it is not theirs to hear about. */
function whereabouts(db: Db, userId: number, wish: { id: number, deletedAt: Date | null }): Gone | 'here' | null {
  const owns = db.select({ wishId: wishOwners.wishId }).from(wishOwners)
    .where(and(eq(wishOwners.wishId, wish.id), eq(wishOwners.userId, userId))).get()
  if (owns) return null
  const onPage = listsOnPageOf(db, userId)
  const own = new Set(db.select({ listId: listOwners.listId }).from(listOwners).where(eq(listOwners.userId, userId)).all().map(row => row.listId))
  const places = db.select({ listId: lists.id, removedAt: listWishes.removedAt, deletedAt: lists.deletedAt }).from(listWishes)
    .innerJoin(lists, eq(lists.id, listWishes.listId))
    .where(eq(listWishes.wishId, wish.id)).all()
    .filter(place => onPage.has(place.listId) && !own.has(place.listId))
    .map(place => ({ listId: place.listId, leftAt: leftListAt(place.removedAt, wish.deletedAt, place.deletedAt) }))
  if (places.some(place => place.leftAt === null)) return 'here'
  const last = places.sort((a, b) => b.leftAt!.getTime() - a.leftAt!.getTime())[0]
  return last ? { listId: last.listId } : null
}

/** An owner who has it took it off because it is there, not because nobody should give it. */
function isIn(db: Db, buyerId: number, wish: { id: number, quantity: number | null }): boolean {
  const rows = db.select().from(received).where(eq(received.wishId, wish.id)).all()
  if (rows.some(row => row.fromUserId === buyerId)) return true
  const most = Math.max(0, ...Map.groupBy(rows, row => row.userId).values().map(own => own.reduce((sum, row) => sum + row.quantity, 0)))
  return wish.quantity !== null && most >= wish.quantity
}

const noticeOf = (userId: number, wishId: number) =>
  and(eq(notices.kind, 'wish_gone'), eq(notices.userId, userId), eq(notices.wishId, wishId))

export function tellBuyers(db: Db, now = new Date()): number {
  return db.transaction((tx) => {
    // What they no longer give needs no telling.
    for (const { id, userId, wishId } of tx.select().from(notices).where(eq(notices.kind, 'wish_gone')).all()) {
      const ticked = tx.select({ id: purchases.id }).from(purchases).where(and(eq(purchases.userId, userId), eq(purchases.wishId, wishId!))).get()
      if (!ticked) tx.delete(notices).where(eq(notices.id, id)).run()
    }

    const left = tx.select({ wishId: listWishes.wishId }).from(listWishes)
      .innerJoin(lists, eq(lists.id, listWishes.listId))
      .where(or(isNotNull(listWishes.removedAt), isNotNull(lists.deletedAt)))
    const rows = tx.select({ purchase: purchases, wish: wishes }).from(purchases)
      .innerJoin(wishes, eq(wishes.id, purchases.wishId))
      .where(or(isNotNull(purchases.goneToldAt), isNotNull(wishes.deletedAt), inArray(wishes.id, left))).all()
    let told = 0
    for (const { purchase, wish } of rows) {
      const { id, userId } = purchase
      const place = whereabouts(tx, userId, wish)
      if (place === 'here') {
        // Back on a list: if it goes again, that is news again.
        if (purchase.goneToldAt === null) continue
        tx.update(purchases).set({ goneToldAt: null }).where(eq(purchases.id, id)).run()
        tx.delete(notices).where(noticeOf(userId, wish.id)).run()
        continue
      }
      if (place === null || purchase.goneToldAt !== null) continue
      if (purchase.givenQuantity >= purchase.quantity || isIn(tx, userId, wish)) continue
      // The reader is its actor: it names no one who did it, and stays when that account goes.
      tx.insert(notices).values({ userId, kind: 'wish_gone', actorId: userId, title: wish.title, wishId: wish.id, listId: place.listId, createdAt: now }).run()
      tx.update(purchases).set({ goneToldAt: now }).where(eq(purchases.id, id)).run()
      told++
    }
    return told
  }, { behavior: 'immediate' })
}

export interface GoneWish { token: string | null, list: string, owners: string[] }

/** The list a `wish_gone` notice is about. Its address only while the reader has the list and still sees the wish there. */
export function goneWish(db: Db, userId: number, notice: { listId: number | null, wishId: number | null }, now = new Date()): GoneWish | null {
  if (notice.listId === null || notice.wishId === null) return null
  const row = db.select({ list: lists, removedAt: listWishes.removedAt, clearedAt: listWishes.clearedAt, wishDeletedAt: wishes.deletedAt }).from(listWishes)
    .innerJoin(lists, eq(lists.id, listWishes.listId))
    .innerJoin(wishes, eq(wishes.id, listWishes.wishId))
    .where(and(eq(listWishes.listId, notice.listId), eq(listWishes.wishId, notice.wishId))).get()
  if (!row) return null
  const leftAt = leftListAt(row.removedAt, row.wishDeletedAt, row.list.deletedAt)
  const seen = listsOnPageOf(db, userId).has(row.list.id) && (leftAt === null || keptForBuyers(leftAt, row.clearedAt, now))
  const owners = db.select({ name: users.displayName }).from(listOwners).innerJoin(users, eq(users.id, listOwners.userId))
    .where(eq(listOwners.listId, row.list.id)).orderBy(listOwners.addedAt, listOwners.userId).all().map(owner => owner.name)
  return { token: seen ? row.list.token : null, list: row.list.title, owners }
}

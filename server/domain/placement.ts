import { and, asc, count, eq, inArray, isNotNull, isNull, max, min, type SQL } from 'drizzle-orm'
import type { SQLiteSelect } from 'drizzle-orm/sqlite-core'
import type { Db } from '../db/client'
import { listOldTokens, listOwners, listSections, lists, listWishes, wishOwners, wishes } from '../db/schema'
import { DomainError } from './errors'
import { shareReceived } from './received'

export const MAX_LIVE_WISHES = 200
// A deleted wish is kept for a while (server/domain/purge.ts), so a second ceiling stops someone
// filling the disk by adding and deleting.
export const MAX_WISHES_EVER = 500

export const onListNow: SQL = and(isNull(listWishes.removedAt), isNull(wishes.deletedAt), isNull(lists.deletedAt))!

export function inListOrder<T extends SQLiteSelect>(query: T) {
  return query
    .leftJoin(listSections, and(eq(listSections.id, listWishes.sectionId), eq(listSections.listId, listWishes.listId)))
    .orderBy(
      isNotNull(listSections.id),
      asc(listSections.position),
      asc(listSections.id),
      asc(listWishes.position),
      asc(wishes.createdAt),
      asc(wishes.id),
    )
}

export function wishOnList(db: Db, token: string, wishId: number, options: { old?: boolean } = {}) {
  const onList = (list: SQL) => db.select({ wish: wishes, list: lists, placement: listWishes }).from(lists)
    .innerJoin(listWishes, eq(listWishes.listId, lists.id))
    .innerJoin(wishes, eq(wishes.id, listWishes.wishId))
    .where(and(list, eq(wishes.id, wishId)))
    .get()
  const row = onList(eq(lists.token, token))
  if (row) {
    const live = row.placement.removedAt === null && row.wish.deletedAt === null && row.list.deletedAt === null
    return { ...row, live, old: false }
  }
  const before = options.old
    ? db.select({ listId: listOldTokens.listId }).from(listOldTokens).where(eq(listOldTokens.token, token)).get()
    : undefined
  const left = before && onList(eq(lists.id, before.listId))
  if (!left) throw new DomainError('not_found')
  return { ...left, live: false, old: true }
}

export function ownsWish(db: Db, wishId: number, userId: number): boolean {
  return db.select({ userId: wishOwners.userId }).from(wishOwners)
    .where(and(eq(wishOwners.wishId, wishId), eq(wishOwners.userId, userId))).get() !== undefined
}

export function ownedWishOnList(db: Db, userId: number, token: string, wishId: number) {
  const { wish, live } = wishOnList(db, token, wishId)
  if (!live || !ownsWish(db, wishId, userId)) throw new DomainError('not_found')
  return wish
}

export function assertRoom(db: Db, listId: number, adding = 1): void {
  const { ever } = db.select({ ever: count() }).from(listWishes).where(eq(listWishes.listId, listId)).get()!
  if (ever + adding > MAX_WISHES_EVER) throw new DomainError('wish_limit_ever')
  const { live } = db.select({ live: count() }).from(listWishes)
    .innerJoin(wishes, eq(wishes.id, listWishes.wishId))
    .innerJoin(lists, eq(lists.id, listWishes.listId))
    .where(and(eq(listWishes.listId, listId), onListNow))
    .get()!
  if (live + adding > MAX_LIVE_WISHES) throw new DomainError('wish_limit')
}

export function putOnList(db: Db, listId: number, wishId: number, place?: { position?: number, sectionId?: number | null, joinOrder?: number, namesLists?: boolean }): void {
  const placements = db.select({ listId: listWishes.listId, joinOrder: listWishes.joinOrder, removedAt: listWishes.removedAt })
    .from(listWishes).where(eq(listWishes.wishId, wishId)).all()
  const here = placements.find(placement => placement.listId === listId)
  if (here && here.removedAt === null) return

  const joinOrder = place?.joinOrder ?? (placements.length === 0 ? 0 : Math.max(...placements.map(placement => placement.joinOrder)) + 1)
  const addedAt = new Date()
  const position = place?.position ?? bottomOf(db, listId)
  const sectionId = sectionOn(db, listId, place?.sectionId)
  const namesLists = place?.namesLists ?? false
  if (here) {
    db.update(listWishes).set({ removedAt: null, clearedAt: null, addedAt, joinOrder, position, sectionId, namesLists })
      .where(and(eq(listWishes.listId, listId), eq(listWishes.wishId, wishId))).run()
  }
  else {
    db.insert(listWishes).values({ listId, wishId, addedAt, joinOrder, position, sectionId, namesLists }).run()
  }
  settleOwners(db, [wishId])
}

export function bottomOf(db: Db, listId: number): number {
  const { highest } = db.select({ highest: max(listWishes.position) }).from(listWishes)
    .where(eq(listWishes.listId, listId)).get()!
  return highest === null ? 0 : highest + 1
}

function sectionOn(db: Db, listId: number, sectionId: number | null | undefined): number | null {
  if (sectionId === undefined || sectionId === null) return null
  const row = db.select({ id: listSections.id }).from(listSections)
    .where(and(eq(listSections.id, sectionId), eq(listSections.listId, listId))).get()
  return row?.id ?? null
}

export function takeOffList(db: Db, listId: number, wishId: number, clearForBuyers = false): number[] {
  const now = new Date()
  db.update(listWishes).set({ removedAt: now, clearedAt: clearForBuyers ? now : null })
    .where(and(eq(listWishes.listId, listId), eq(listWishes.wishId, wishId), isNull(listWishes.removedAt))).run()
  return settleOwners(db, [wishId]).map(gone => gone.userId)
}

export function settleOwners(db: Db, wishIds: number[]): { wishId: number, userId: number }[] {
  const stopped: { wishId: number, userId: number }[] = []
  for (const wishId of new Set(wishIds)) {
    const shownOn = db.select({ listId: listWishes.listId, userId: listOwners.userId }).from(listWishes)
      .innerJoin(wishes, eq(wishes.id, listWishes.wishId))
      .innerJoin(lists, eq(lists.id, listWishes.listId))
      .leftJoin(listOwners, eq(listOwners.listId, lists.id))
      .where(and(eq(listWishes.wishId, wishId), onListNow))
      .all()
    const shouldOwn = new Set(shownOn.flatMap(row => row.userId ?? []))
    const owns = db.select({ userId: wishOwners.userId }).from(wishOwners).where(eq(wishOwners.wishId, wishId)).all()
      .map(row => row.userId)
      .sort((a, b) => a - b)

    const leaving = owns.filter(userId => !shouldOwn.has(userId))
    if (leaving.length > 0) {
      db.delete(wishOwners).where(and(eq(wishOwners.wishId, wishId), inArray(wishOwners.userId, leaving))).run()
    }
    for (const userId of shouldOwn) {
      if (owns.includes(userId)) continue
      db.insert(wishOwners).values({ wishId, userId }).run()
      shareReceived(db, wishId, userId)
    }
    // With nobody left to hide, a later link starts out visible again.
    if (shouldOwn.size < 2) {
      db.update(wishes).set({ hideOwners: false }).where(and(eq(wishes.id, wishId), eq(wishes.hideOwners, true))).run()
    }
    if (shownOn.length === 0) {
      db.update(wishes).set({ deletedAt: new Date() }).where(and(eq(wishes.id, wishId), isNull(wishes.deletedAt))).run()
    }
    stopped.push(...leaving.map(userId => ({ wishId, userId })))
  }
  return stopped
}

export function standing(db: Db, wishId: number, userId: number): number | null {
  const { lowest } = db.select({ lowest: min(listWishes.joinOrder) }).from(listWishes)
    .innerJoin(wishes, eq(wishes.id, listWishes.wishId))
    .innerJoin(lists, eq(lists.id, listWishes.listId))
    .innerJoin(listOwners, eq(listOwners.listId, lists.id))
    .where(and(eq(listWishes.wishId, wishId), eq(listOwners.userId, userId), onListNow))
    .get()!
  return lowest
}

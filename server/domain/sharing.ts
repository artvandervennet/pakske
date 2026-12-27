import { and, asc, eq, inArray } from 'drizzle-orm'
import type { ListTarget } from '../../shared/schemas/input'
import type { Db } from '../db/client'
import { listOwners, lists, listWishes, wishLinks, wishOwners, wishes } from '../db/schema'
import { DomainError } from './errors'
import { targetListId } from './lists'
import { addNotice } from './notices'
import { moveReceived } from './received'
import { assertRoom, onListNow, ownedWishOnList, ownsWish, putOnList, standing, takeOffList, wishOnList } from './placement'

type Landed = { token: string, title: string, wishId: number }

function wishToAdd(db: Db, userId: number, token: string, wishId: number) {
  const { wish, live } = wishOnList(db, token, wishId)
  if (!live) throw new DomainError('wish_removed')
  if (ownsWish(db, wishId, userId)) throw new DomainError('forbidden')
  return wish
}

export function linkWish(db: Db, userId: number, token: string, wishId: number, target: ListTarget): Landed {
  return db.transaction((tx) => {
    const wish = wishToAdd(tx, userId, token, wishId)
    const list = targetListId(tx, userId, target)
    assertRoom(tx, list.id)
    const earlier = tx.select({ userId: wishOwners.userId }).from(wishOwners).where(eq(wishOwners.wishId, wishId)).all()
    if (earlier.length === 0) throw new DomainError('forbidden')
    putOnList(tx, list.id, wishId)
    tx.insert(wishLinks).values({ wishId, userId }).onConflictDoNothing().run()
    for (const owner of earlier) {
      addNotice(tx, { userId: owner.userId, kind: 'wish_linked', actorId: userId, title: wish.title, wishId })
    }
    return { token: list.token, title: list.title, wishId }
  }, { behavior: 'immediate' })
}

export function copyWish(db: Db, userId: number, token: string, wishId: number, target: ListTarget): Landed {
  return db.transaction((tx) => {
    const wish = wishToAdd(tx, userId, token, wishId)
    const list = targetListId(tx, userId, target)
    assertRoom(tx, list.id)
    return { token: list.token, title: list.title, wishId: copyWishOnto(tx, wish, list.id) }
  }, { behavior: 'immediate' })
}

export function copyWishOnto(db: Db, wish: typeof wishes.$inferSelect, listId: number, like?: { position: number, createdAt: Date, sectionId: number | null }): number {
  const copy = db.insert(wishes).values({
    title: wish.title,
    description: wish.description,
    urls: wish.urls,
    imageFile: wish.imageFile,
    imageFromLink: wish.imageFromLink,
    quantity: wish.quantity,
    priceCents: wish.priceCents,
    priceCurrency: wish.priceCurrency,
    priceFromLink: wish.priceFromLink,
    createdAt: like?.createdAt,
  }).returning({ id: wishes.id }).get()
  putOnList(db, listId, copy.id, like && { position: like.position, sectionId: like.sectionId })
  return copy.id
}

function theirPlacements(db: Db, wishId: number, userId: number) {
  return db.select({ listId: listWishes.listId, joinOrder: listWishes.joinOrder, position: listWishes.position, sectionId: listWishes.sectionId }).from(listWishes)
    .innerJoin(wishes, eq(wishes.id, listWishes.wishId))
    .innerJoin(lists, eq(lists.id, listWishes.listId))
    .innerJoin(listOwners, eq(listOwners.listId, lists.id))
    .where(and(eq(listWishes.wishId, wishId), eq(listOwners.userId, userId), onListNow))
    .orderBy(asc(listWishes.listId))
    .all()
}

export function mayUnlink(db: Db, wishId: number, actorId: number, targetId: number): boolean {
  if (actorId === targetId || !ownsWish(db, wishId, actorId) || !ownsWish(db, wishId, targetId)) return false
  const actorStanding = standing(db, wishId, actorId)
  if (actorStanding === null) return false
  return theirPlacements(db, wishId, targetId).every(placement => placement.joinOrder > actorStanding)
}

/** The copy is not counted against the list's limits: whoever is unlinked didn't choose it, so it must never fail. */
export function unlink(db: Db, actorId: number, wishId: number, targetId: number): void {
  const wish = db.select().from(wishes).where(eq(wishes.id, wishId)).get()!
  const copies = new Map<number, number>()
  const stopped = new Set<number>()
  for (const { listId, position, sectionId } of theirPlacements(db, wishId, targetId)) {
    for (const userId of takeOffList(db, listId, wishId)) stopped.add(userId)
    copies.set(listId, copyWishOnto(db, wish, listId, { position, createdAt: wish.createdAt, sectionId }))
  }
  for (const userId of stopped) {
    const theirs = db.select({ listId: listOwners.listId }).from(listOwners)
      .where(and(eq(listOwners.userId, userId), inArray(listOwners.listId, [...copies.keys()])))
      .orderBy(asc(listOwners.listId))
      .get()!
    addNotice(db, { userId, kind: 'wish_unlinked', actorId, title: wish.title, wishId: copies.get(theirs.listId) })
    moveReceived(db, userId, wishId, copies.get(theirs.listId)!)
  }
}

export function unlinkOwner(db: Db, actorId: number, token: string, wishId: number, targetId: number): void {
  db.transaction((tx) => {
    ownedWishOnList(tx, actorId, token, wishId)
    if (!ownsWish(tx, wishId, targetId)) throw new DomainError('not_found')
    if (!mayUnlink(tx, wishId, actorId, targetId)) throw new DomainError('forbidden')
    unlink(tx, actorId, wishId, targetId)
  }, { behavior: 'immediate' })
}

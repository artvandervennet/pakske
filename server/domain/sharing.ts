import { and, asc, eq, inArray, isNull, ne } from 'drizzle-orm'
import type { ListTarget } from '../../shared/schemas/input'
import type { Db } from '../db/client'
import { linkChanges, listOwners, lists, listWishes, wishLinks, wishOwners, wishes } from '../db/schema'
import { DomainError } from './errors'
import { ownersOfList, targetListId } from './lists'
import { addNotice } from './notices'
import { moveReceived } from './received'
import { assertRoom, onListNow, ownedWishOnList, ownsWish, putOnList, standing, takeOffList, wishOnList } from './placement'
import { recordChanges } from './undo'

type Landed = { token: string, title: string, wishId: number }

function wishToAdd(db: Db, userId: number, token: string, wishId: number) {
  const { wish, live } = wishOnList(db, token, wishId)
  if (!live) throw new DomainError('wish_removed')
  if (ownsWish(db, wishId, userId)) throw new DomainError('forbidden')
  return wish
}

export function linkWish(db: Db, userId: number, token: string, wishId: number, target: ListTarget, { hidden = false } = {}): Landed {
  return db.transaction((tx) => {
    const wish = wishToAdd(tx, userId, token, wishId)
    const list = targetListId(tx, userId, target)
    assertRoom(tx, list.id)
    const earlier = tx.select({ userId: wishOwners.userId }).from(wishOwners).where(eq(wishOwners.wishId, wishId)).all()
    if (earlier.length === 0) throw new DomainError('forbidden')
    putOnList(tx, list.id, wishId)
    tx.insert(wishLinks).values({ wishId, userId }).onConflictDoNothing().run()
    if (hidden) hideOwners(tx, userId, wishId)
    for (const owner of earlier) {
      addNotice(tx, { userId: owner.userId, kind: 'wish_linked', actorId: userId, title: wish.title, wishId })
    }
    return { token: list.token, title: list.title, wishId }
  }, { behavior: 'immediate' })
}

/** Linking only ever hides. Showing the names again is a choice of its own (`updateWish`). */
export function hideOwners(db: Db, userId: number, wishId: number): void {
  const wish = db.select().from(wishes).where(eq(wishes.id, wishId)).get()!
  if (wish.hideOwners) {
    // Undoing an earlier secret link must not show this one.
    const others = db.select({ id: wishLinks.id }).from(wishLinks).where(and(eq(wishLinks.wishId, wishId), ne(wishLinks.userId, userId)))
    db.delete(linkChanges).where(and(eq(linkChanges.field, 'hideOwners'), inArray(linkChanges.linkId, others))).run()
    return
  }
  recordChanges(db, wishId, userId, wish, { hideOwners: true })
  db.update(wishes).set({ hideOwners: true }).where(eq(wishes.id, wishId)).run()
}

const wishOwnerIds = (db: Db, wishId: number) =>
  db.select({ userId: wishOwners.userId }).from(wishOwners).where(eq(wishOwners.wishId, wishId)).all().map(row => row.userId)

export function placeWishes(db: Db, userId: number, token: string, wishIds: number[], target: ListTarget, shown: boolean): { token: string, title: string, placed: number } {
  return db.transaction((tx) => {
    const named = [...new Set(wishIds)]
    for (const wishId of named) ownedWishOnList(tx, userId, token, wishId)
    const list = targetListId(tx, userId, target)
    const there = new Set(tx.select({ wishId: listWishes.wishId }).from(listWishes)
      .where(and(eq(listWishes.listId, list.id), isNull(listWishes.removedAt))).all().map(row => row.wishId))
    const arriving = named.filter(wishId => !there.has(wishId))
    if (arriving.length === 0) throw new DomainError('already_on_list')
    assertRoom(tx, list.id, arriving.length)
    const source = tx.select({ id: lists.id }).from(lists).where(eq(lists.token, token)).get()!
    const sourceOwnerIds = ownersOfList(tx, source.id).map(owner => owner.userId)
    const listOwnerIds = ownersOfList(tx, list.id).map(owner => owner.userId)
    for (const wishId of arriving) {
      const namedBefore = new Set(wishOwnerIds(tx, wishId).filter(ownerId => !sourceOwnerIds.includes(ownerId)))
      // Their own standing, not the next number: taking the wish off the first list afterwards
      // must not let someone who joined later unlink them. With other owners on the list it is
      // the lowest standing among them, so none of them gets ahead of someone who linked before.
      const standings = listOwnerIds.map(ownerId => standing(tx, wishId, ownerId))
      const joinOrder = standings.includes(null) ? undefined : Math.max(...standings as number[])
      putOnList(tx, list.id, wishId, { joinOrder })
      nameLists(tx, userId, wishId, shown)
      // Either list would say "with" someone the first one didn't name, and give the other away.
      const givesAway = wishOwnerIds(tx, wishId)
        .some(ownerId => !namedBefore.has(ownerId) && !(sourceOwnerIds.includes(ownerId) && listOwnerIds.includes(ownerId)))
      if (givesAway && !shown) hideOwners(tx, userId, wishId)
    }
    return { token: list.token, title: list.title, placed: arriving.length }
  }, { behavior: 'immediate' })
}

export function showLists(db: Db, userId: number, token: string, wishId: number, shown: boolean): void {
  db.transaction((tx) => {
    ownedWishOnList(tx, userId, token, wishId)
    nameLists(tx, userId, wishId, shown)
  }, { behavior: 'immediate' })
}

/** On this person's own lists only, so nobody can make a list of someone else's known. */
function nameLists(db: Db, userId: number, wishId: number, shown: boolean): void {
  const own = theirPlacements(db, wishId, userId).map(placement => placement.listId)
  db.update(listWishes).set({ namesLists: shown }).where(and(eq(listWishes.wishId, wishId), inArray(listWishes.listId, own))).run()
}

export function copyWish(db: Db, userId: number, token: string, wishId: number, target: ListTarget): Landed {
  return db.transaction((tx) => {
    const wish = wishToAdd(tx, userId, token, wishId)
    const list = targetListId(tx, userId, target)
    assertRoom(tx, list.id)
    return { token: list.token, title: list.title, wishId: copyWishOnto(tx, wish, list.id) }
  }, { behavior: 'immediate' })
}

export function copyWishOnto(db: Db, wish: typeof wishes.$inferSelect, listId: number, like?: { position: number, createdAt: Date, sectionId: number | null, namesLists: boolean }): number {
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
  putOnList(db, listId, copy.id, like && { position: like.position, sectionId: like.sectionId, namesLists: like.namesLists })
  return copy.id
}

function theirPlacements(db: Db, wishId: number, userId: number) {
  return db.select({ listId: listWishes.listId, joinOrder: listWishes.joinOrder, position: listWishes.position, sectionId: listWishes.sectionId, namesLists: listWishes.namesLists }).from(listWishes)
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
  const placements = theirPlacements(db, wishId, targetId)
  const stopped = new Set<number>()
  // One copy for all their lists: they linked those themselves, and that stays.
  let copyId: number | undefined
  for (const { listId, position, sectionId, namesLists } of placements) {
    for (const userId of takeOffList(db, listId, wishId)) stopped.add(userId)
    if (copyId === undefined) copyId = copyWishOnto(db, wish, listId, { position, createdAt: wish.createdAt, sectionId, namesLists })
    else putOnList(db, listId, copyId, { position, sectionId, namesLists })
  }
  if (copyId === undefined) return
  const copyOwners = db.select({ userId: wishOwners.userId }).from(wishOwners).where(eq(wishOwners.wishId, copyId)).all()
  if (wish.hideOwners && copyOwners.length > 1) db.update(wishes).set({ hideOwners: true }).where(eq(wishes.id, copyId)).run()
  for (const userId of stopped) {
    addNotice(db, { userId, kind: 'wish_unlinked', actorId, title: wish.title, wishId: copyId })
    moveReceived(db, userId, wishId, copyId)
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

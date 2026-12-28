import { and, asc, eq, isNull } from 'drizzle-orm'
import type { NewWish } from '../../shared/schemas/list'
import type { Db } from '../db/client'
import { listFollows, lists, notices, noticeWishes, wishOwners } from '../db/schema'
import { DomainError } from './errors'
import { getListFeed } from './list-feed'
import { listsOnPageOf } from './lists-on-page'
import { ownersOfList } from './lists'

// The notices about new wishes on other people's lists. They are made and read from a list's
// feed, so from what a visitor sees, and nothing here reads what buyers did. The owners are
// never told who follows.

/** A wish waits this long before anyone hears of it: it may still be getting its words, or be a mistake. */
export const SETTLE_MS = 30 * 60 * 1000

/** The list, when it is someone else's, is live, and is on this person's page. */
function followable(db: Db, userId: number, token: string): number {
  const list = db.select({ id: lists.id }).from(lists).where(and(eq(lists.token, token), isNull(lists.deletedAt))).get()
  if (!list) throw new DomainError('not_found')
  if (ownersOfList(db, list.id).some(owner => owner.userId === userId)) throw new DomainError('forbidden')
  if (!listsOnPageOf(db, userId).has(list.id)) throw new DomainError('not_found')
  return list.id
}

export function followList(db: Db, userId: number, token: string, now = new Date()): void {
  db.transaction((tx) => {
    const listId = followable(tx, userId, token)
    tx.insert(listFollows).values({ userId, listId, toldUntil: now, createdAt: now }).onConflictDoNothing().run()
  }, { behavior: 'immediate' })
}

/** What was already told stays under the bell. */
export function unfollowList(db: Db, userId: number, token: string): void {
  const list = db.select({ id: lists.id }).from(lists).where(eq(lists.token, token)).get()
  if (list) db.delete(listFollows).where(and(eq(listFollows.userId, userId), eq(listFollows.listId, list.id))).run()
}

/** For who lost the list, or everyone when it got a new link: its notices go too, or they would lead to the new address. */
export function cutFollow(db: Db, listId: number, userId?: number): void {
  db.delete(listFollows).where(and(eq(listFollows.listId, listId), userId === undefined ? undefined : eq(listFollows.userId, userId))).run()
  db.delete(notices).where(and(eq(notices.kind, 'wishes_added'), eq(notices.listId, listId), userId === undefined ? undefined : eq(notices.userId, userId))).run()
}

export function isFollowing(db: Db, userId: number, token: string): boolean {
  return followedLists(db, userId).some(list => list.token === token)
}

/** Only lists that are still on this person's page: following one is no way to keep its link. */
export function followedLists(db: Db, userId: number): { id: number, token: string, title: string, owners: string[], ownerIds: number[], toldUntil: Date }[] {
  const onPage = listsOnPageOf(db, userId)
  return db.select({ id: lists.id, token: lists.token, title: lists.title, toldUntil: listFollows.toldUntil }).from(listFollows)
    .innerJoin(lists, eq(lists.id, listFollows.listId))
    .where(and(eq(listFollows.userId, userId), isNull(lists.deletedAt)))
    .orderBy(asc(listFollows.createdAt), asc(lists.id))
    .all()
    .flatMap((list) => {
      const owners = ownersOfList(db, list.id)
      return onPage.has(list.id) && !owners.some(owner => owner.userId === userId)
        ? [{ ...list, owners: owners.map(owner => owner.name), ownerIds: owners.map(owner => owner.userId) }]
        : []
    })
}

/** Follows of a list that left someone's page, or became theirs, would start again when it comes back. */
function dropStale(db: Db, userId: number): void {
  const kept = new Set(followedLists(db, userId).map(list => list.id))
  const all = db.select({ listId: listFollows.listId }).from(listFollows)
    .innerJoin(lists, eq(lists.id, listFollows.listId))
    .where(and(eq(listFollows.userId, userId), isNull(lists.deletedAt))).all()
  for (const { listId } of all) if (!kept.has(listId)) cutFollow(db, listId, userId)
}

/**
 * One notice per list with new wishes. While nobody read or mailed it, the next wishes on that
 * list join it, so an evening of adding is one line under the bell.
 */
export function tellFollowers(db: Db, now = new Date()): number {
  const until = new Date(now.getTime() - SETTLE_MS)
  const followers = db.selectDistinct({ userId: listFollows.userId }).from(listFollows).orderBy(asc(listFollows.userId)).all()
  let told = 0
  for (const { userId } of followers) {
    db.transaction((tx) => {
      dropStale(tx, userId)
      const own = new Set(tx.select({ wishId: wishOwners.wishId }).from(wishOwners).where(eq(wishOwners.userId, userId)).all().map(row => row.wishId))
      for (const list of followedLists(tx, userId)) {
        const added = getListFeed(tx, list.token)?.wishes.filter(wish => wish.addedAt > list.toldUntil && wish.addedAt <= until && !own.has(wish.id)) ?? []
        const actorId = list.ownerIds[0]
        if (!added.length || actorId === undefined) continue
        const open = tx.select({ id: notices.id }).from(notices)
          .where(and(eq(notices.userId, userId), eq(notices.kind, 'wishes_added'), eq(notices.listId, list.id), isNull(notices.seenAt), isNull(notices.mailedAt))).get()
        const id = open?.id ?? crypto.randomUUID()
        if (open) tx.update(notices).set({ createdAt: now, title: list.title }).where(eq(notices.id, id)).run()
        else tx.insert(notices).values({ id, userId, kind: 'wishes_added', actorId, title: list.title, listId: list.id, createdAt: now }).run()
        tx.insert(noticeWishes).values(added.map(wish => ({ noticeId: id, wishId: wish.id }))).onConflictDoNothing().run()
        tx.update(listFollows).set({ toldUntil: until }).where(and(eq(listFollows.userId, userId), eq(listFollows.listId, list.id))).run()
        told++
      }
    }, { behavior: 'immediate' })
  }
  return told
}

export interface AddedWishes { token: string, title: string, owners: string[], wishes: NewWish[] }

/**
 * What a `wishes_added` notice says now. Null when the list is no longer this person's to see,
 * or when none of its wishes are on it any more.
 */
export function addedWishes(db: Db, userId: number, notice: { id: string, listId: number | null }): AddedWishes | null {
  if (notice.listId === null || !listsOnPageOf(db, userId).has(notice.listId)) return null
  const list = db.select({ token: lists.token }).from(lists).where(and(eq(lists.id, notice.listId), isNull(lists.deletedAt))).get()
  const owners = ownersOfList(db, notice.listId)
  if (!list || owners.some(owner => owner.userId === userId)) return null
  const about = new Set(db.select({ wishId: noticeWishes.wishId }).from(noticeWishes).where(eq(noticeWishes.noticeId, notice.id)).all().map(row => row.wishId))
  const feed = getListFeed(db, list.token)
  const wishes = feed?.wishes.filter(wish => about.has(wish.id)).map(({ id, title, price }) => ({ id, title, price })) ?? []
  return feed && wishes.length ? { token: list.token, title: feed.title, owners: owners.map(owner => owner.name), wishes } : null
}

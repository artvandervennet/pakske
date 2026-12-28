import { and, asc, eq, inArray, isNull } from 'drizzle-orm'
import type { Price } from '../../shared/utils/price'
import { dayOf, hourOf } from '../../shared/utils/day'
import type { Db } from '../db/client'
import { listFollows, lists, users, wishOwners } from '../db/schema'
import { DomainError } from './errors'
import { getListFeed } from './list-feed'
import { listsOnPageOf } from './lists-on-page'
import { ownersOfList } from './lists'

// The mail about new wishes on other people's lists. It is made from a list's feed, so from what
// a visitor sees, and nothing here reads what buyers did. The owners are never told who follows.

const MINUTE = 60 * 1000

/** A wish waits this long before it is mailed: it may still be getting its words, or be a mistake. */
export const SETTLE_MS = 30 * MINUTE

/** Between these hours in Brussels, so a server that was down doesn't mail at night. */
export const UPDATE_HOURS = { from: 17, to: 21 }

export interface Digest {
  user: { id: number, email: string, displayName: string, locale: 'nl' | 'en', createdAt: Date }
  lists: { token: string, title: string, owners: string[], wishes: { id: number, title: string, price: Price | null }[] }[]
  until: Date
}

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
    tx.insert(listFollows).values({ userId, listId, mailedUntil: now, createdAt: now }).onConflictDoNothing().run()
  }, { behavior: 'immediate' })
}

export function unfollowList(db: Db, userId: number, token: string): void {
  const list = db.select({ id: lists.id }).from(lists).where(eq(lists.token, token)).get()
  if (list) unfollowById(db, userId, list.id)
}

export function unfollowById(db: Db, userId: number, listId: number): void {
  db.delete(listFollows).where(and(eq(listFollows.userId, userId), eq(listFollows.listId, listId))).run()
}

export function unfollowAll(db: Db, userId: number): void {
  db.delete(listFollows).where(eq(listFollows.userId, userId)).run()
}

export function isFollowing(db: Db, userId: number, token: string): boolean {
  return followedLists(db, userId).some(list => list.token === token)
}

/** Only lists that are still on this person's page: following one is no way to keep its link. */
export function followedLists(db: Db, userId: number): { id: number, token: string, title: string, owners: string[], mailedUntil: Date }[] {
  const onPage = listsOnPageOf(db, userId)
  return db.select({ id: lists.id, token: lists.token, title: lists.title, mailedUntil: listFollows.mailedUntil }).from(listFollows)
    .innerJoin(lists, eq(lists.id, listFollows.listId))
    .where(and(eq(listFollows.userId, userId), isNull(lists.deletedAt)))
    .orderBy(asc(listFollows.createdAt), asc(lists.id))
    .all()
    .flatMap((list) => {
      const owners = ownersOfList(db, list.id)
      return onPage.has(list.id) && !owners.some(owner => owner.userId === userId) ? [{ ...list, owners: owners.map(owner => owner.name) }] : []
    })
}

/** Follows of a list that left someone's page, or became theirs, would start again when it comes back. */
function dropStale(db: Db, userId: number): void {
  const kept = new Set(followedLists(db, userId).map(list => list.id))
  const all = db.select({ listId: listFollows.listId }).from(listFollows)
    .innerJoin(lists, eq(lists.id, listFollows.listId))
    .where(and(eq(listFollows.userId, userId), isNull(lists.deletedAt))).all()
  const stale = all.map(row => row.listId).filter(id => !kept.has(id))
  if (stale.length) db.delete(listFollows).where(and(eq(listFollows.userId, userId), inArray(listFollows.listId, stale))).run()
}

/** One mail per person per day, with every list that has something new; nobody without news. */
export function dueDigests(db: Db, now = new Date()): Digest[] {
  const hour = hourOf(now)
  if (hour < UPDATE_HOURS.from || hour >= UPDATE_HOURS.to) return []
  const today = dayOf(now)
  const until = new Date(now.getTime() - SETTLE_MS)
  const mailedToday = new Set(db.select({ userId: listFollows.userId }).from(listFollows).where(eq(listFollows.mailedOn, today)).all().map(row => row.userId))
  const followers = db.selectDistinct({ id: users.id, email: users.email, displayName: users.displayName, locale: users.locale, createdAt: users.createdAt, confirmed: users.emailConfirmedAt })
    .from(listFollows).innerJoin(users, eq(users.id, listFollows.userId)).orderBy(asc(users.id)).all()
  return followers.flatMap(({ confirmed, ...user }) => {
    dropStale(db, user.id)
    if (confirmed === null || mailedToday.has(user.id)) return []
    const own = new Set(db.select({ wishId: wishOwners.wishId }).from(wishOwners).where(eq(wishOwners.userId, user.id)).all().map(row => row.wishId))
    const news = followedLists(db, user.id).flatMap(({ token, title, owners, mailedUntil }) => {
      const added = getListFeed(db, token)?.wishes
        .filter(wish => wish.addedAt > mailedUntil && wish.addedAt <= until && !own.has(wish.id))
        .map(({ id, title, price }) => ({ id, title, price })) ?? []
      return added.length ? [{ token, title, owners, wishes: added }] : []
    })
    return news.length ? [{ user, lists: news, until }] : []
  })
}

export function digestSent(db: Db, digest: Digest, now = new Date()): void {
  db.transaction((tx) => {
    const mine = eq(listFollows.userId, digest.user.id)
    tx.update(listFollows).set({ mailedOn: dayOf(now) }).where(mine).run()
    const mailed = tx.select({ id: lists.id }).from(lists).where(inArray(lists.token, digest.lists.map(list => list.token))).all().map(row => row.id)
    tx.update(listFollows).set({ mailedUntil: digest.until }).where(and(mine, inArray(listFollows.listId, mailed))).run()
  }, { behavior: 'immediate' })
}

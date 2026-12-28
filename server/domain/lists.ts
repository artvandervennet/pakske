import { and, asc, count, desc, eq, isNotNull, isNull, max, notInArray, or, sql } from 'drizzle-orm'
import type { Db } from '../db/client'
import { invites, listFollows, listFriends, listOldTokens, listOwners, lists, listVisits, listWishes, notices, users, wishes } from '../db/schema'
import type { ListTarget } from '../../shared/schemas/input'
import type { MyLists, OwnedList } from '../../shared/schemas/list'
import { DomainError } from './errors'
import { addNotice } from './notices'
import { onListNow, settleOwners, takeOffList } from './placement'
import { newListToken } from './tokens'

const MAX_LISTS_PER_USER = 50
// A deleted list is kept for a while (server/domain/purge.ts), so a second ceiling stops someone
// filling the disk by making and deleting.
const MAX_LISTS_EVER = 200

export function assertListRoom(db: Db, userId: number): void {
  const { ever } = db.select({ ever: count() }).from(listOwners).where(eq(listOwners.userId, userId)).get()!
  if (ever >= MAX_LISTS_EVER) throw new DomainError('list_limit_ever')
  const { live } = db.select({ live: count() }).from(listOwners)
    .innerJoin(lists, eq(lists.id, listOwners.listId))
    .where(and(eq(listOwners.userId, userId), isNull(lists.deletedAt)))
    .get()!
  if (live >= MAX_LISTS_PER_USER) throw new DomainError('list_limit')
}

export function insertList(db: Db, userId: number, title: string): { id: number, token: string, title: string } {
  const list = db.insert(lists).values({ token: newListToken(), title }).returning().get()
  db.insert(listOwners).values({ listId: list.id, userId }).run()
  return { id: list.id, token: list.token, title: list.title }
}

export function createList(db: Db, userId: number, title: string): { token: string, title: string } {
  return db.transaction((tx) => {
    assertListRoom(tx, userId)
    const list = insertList(tx, userId, title)
    return { token: list.token, title: list.title }
  }, { behavior: 'immediate' })
}

export function targetListId(db: Db, userId: number, target: ListTarget): { id: number, token: string, title: string } {
  if ('newList' in target) {
    assertListRoom(db, userId)
    return insertList(db, userId, target.newList)
  }
  const id = ownedListId(db, userId, target.list)
  return db.select({ id: lists.id, token: lists.token, title: lists.title }).from(lists).where(eq(lists.id, id)).get()!
}

export function ownedListId(db: Db, userId: number, token: string): number {
  const row = db.select({ id: lists.id }).from(lists)
    .innerJoin(listOwners, eq(listOwners.listId, lists.id))
    .where(and(eq(lists.token, token), eq(listOwners.userId, userId), isNull(lists.deletedAt)))
    .get()
  if (!row) throw new DomainError('not_found')
  return row.id
}

export function changeList(db: Db, userId: number, token: string, change: { title?: string, note?: string | null }): { title: string, note: string | null } {
  return db.update(lists).set(change).where(eq(lists.id, ownedListId(db, userId, token)))
    .returning({ title: lists.title, note: lists.note }).get()!
}

export function wishesMarkedOn(db: Db, listId: number): number[] {
  return db.select({ wishId: listWishes.wishId }).from(listWishes)
    .where(and(eq(listWishes.listId, listId), isNull(listWishes.removedAt))).all()
    .map(row => row.wishId)
}

export function ownersOfList(db: Db, listId: number): { userId: number, name: string }[] {
  return db.select({ userId: listOwners.userId, name: users.displayName }).from(listOwners)
    .innerJoin(users, eq(users.id, listOwners.userId))
    .where(eq(listOwners.listId, listId))
    .orderBy(asc(listOwners.addedAt), asc(listOwners.userId))
    .all()
}

export function deleteList(db: Db, userId: number, token: string, options: { clearForBuyers?: boolean } = {}): void {
  db.transaction((tx) => {
    const listId = ownedListId(tx, userId, token)
    if (ownersOfList(tx, listId).length > 1) throw new DomainError('list_shared')
    removeList(tx, listId, options.clearForBuyers)
  }, { behavior: 'immediate' })
}

export function removeList(db: Db, listId: number, clearForBuyers = false): void {
  for (const wishId of wishesMarkedOn(db, listId)) takeOffList(db, listId, wishId, clearForBuyers)
  if (clearForBuyers) {
    db.update(listWishes).set({ clearedAt: new Date() }).where(and(eq(listWishes.listId, listId), isNull(listWishes.clearedAt))).run()
  }
  db.update(lists).set({ deletedAt: new Date() }).where(eq(lists.id, listId)).run()
  db.delete(listFriends).where(eq(listFriends.listId, listId)).run()
  db.delete(notices).where(and(eq(notices.kind, 'list_shown'), eq(notices.listId, listId))).run()
}

export function listsOwnedAlone(db: Db, userId: number): number[] {
  return db.select({ id: lists.id }).from(lists)
    .innerJoin(listOwners, eq(listOwners.listId, lists.id))
    .where(and(eq(listOwners.userId, userId), isNull(lists.deletedAt)))
    .all()
    .map(list => list.id)
    .filter(id => ownersOfList(db, id).length === 1)
}

export function endInviteLinks(db: Db, listId: number): void {
  db.delete(invites).where(and(eq(invites.listId, listId), eq(invites.kind, 'list'), isNull(invites.sentTo))).run()
}

export function dropInvitesOf(db: Db, listId: number, userId: number): void {
  db.delete(invites).where(and(
    eq(invites.listId, listId),
    eq(invites.createdBy, userId),
    or(eq(invites.kind, 'list'), isNotNull(invites.sentTo)),
  )).run()
  db.delete(invites).where(and(eq(invites.listId, listId), eq(invites.kind, 'list'), eq(invites.sentTo, userId))).run()
}

function dropOwner(db: Db, listId: number, userId: number): void {
  db.delete(listOwners).where(and(eq(listOwners.listId, listId), eq(listOwners.userId, userId))).run()
  db.delete(listFriends).where(and(eq(listFriends.listId, listId), eq(listFriends.shownBy, userId))).run()
  db.delete(notices).where(and(eq(notices.kind, 'list_shown'), eq(notices.listId, listId), eq(notices.actorId, userId))).run()
  dropInvitesOf(db, listId, userId)
  settleOwners(db, wishesMarkedOn(db, listId))
}

export function leaveList(db: Db, userId: number, token: string): void {
  db.transaction((tx) => {
    const listId = ownedListId(tx, userId, token)
    if (ownersOfList(tx, listId).length === 1) throw new DomainError('last_owner')
    dropOwner(tx, listId, userId)
  }, { behavior: 'immediate' })
}

export function removeOwner(db: Db, userId: number, token: string, ownerId: number): void {
  db.transaction((tx) => {
    const listId = ownedListId(tx, userId, token)
    const owners = ownersOfList(tx, listId).map(owner => owner.userId)
    const theirs = owners.indexOf(ownerId)
    if (theirs === -1) throw new DomainError('not_found')
    if (theirs <= owners.indexOf(userId)) throw new DomainError('forbidden')
    const list = tx.select({ title: lists.title }).from(lists).where(eq(lists.id, listId)).get()!
    dropOwner(tx, listId, ownerId)
    endInviteLinks(tx, listId)
    addNotice(tx, { userId: ownerId, kind: 'list_removed', actorId: userId, title: list.title, listId })
  }, { behavior: 'immediate' })
}

export function coOwnersOf(db: Db, viewerId: number, token: string): { id: number, name: string, canRemove: boolean }[] {
  const owners = ownersOfList(db, ownedListId(db, viewerId, token))
  const mine = owners.findIndex(owner => owner.userId === viewerId)
  return owners
    .map((owner, index) => ({ id: owner.userId, name: owner.name, canRemove: index > mine }))
    .filter(owner => owner.id !== viewerId)
}

export function relinkList(db: Db, userId: number, token: string): { token: string } {
  return db.transaction((tx) => {
    const listId = ownedListId(tx, userId, token)
    const list = tx.select({ title: lists.title }).from(lists).where(eq(lists.id, listId)).get()!
    const owners = ownersOfList(tx, listId).map(owner => owner.userId)
    const fresh = newListToken()
    tx.insert(listOldTokens).values({ token, listId }).run()
    tx.update(lists).set({ token: fresh }).where(eq(lists.id, listId)).run()
    tx.delete(listVisits).where(and(eq(listVisits.listId, listId), notInArray(listVisits.userId, owners))).run()
    // Or a mail would hand the new address to whoever it was meant to keep out.
    tx.delete(listFollows).where(eq(listFollows.listId, listId)).run()
    endInviteLinks(tx, listId)
    for (const owner of owners) {
      if (owner !== userId) addNotice(tx, { userId: owner, kind: 'list_relinked', actorId: userId, title: list.title, listId })
    }
    return { token: fresh }
  }, { behavior: 'immediate' })
}

export function listOwnedLists(db: Db, userId: number): OwnedList[] {
  const lastTouched = sql`max(${listOwners.addedAt}, coalesce(${listVisits.openedAt}, 0))`
  return db.select({ id: lists.id, token: lists.token, title: lists.title }).from(lists)
    .innerJoin(listOwners, eq(listOwners.listId, lists.id))
    .leftJoin(listVisits, and(eq(listVisits.listId, lists.id), eq(listVisits.userId, userId)))
    .where(and(eq(listOwners.userId, userId), isNull(lists.deletedAt)))
    .orderBy(desc(lastTouched), desc(lists.id))
    .all()
    .map(({ id, token, title }) => {
      const { total } = db.select({ total: count() }).from(listWishes)
        .innerJoin(wishes, eq(wishes.id, listWishes.wishId))
        .innerJoin(lists, eq(lists.id, listWishes.listId))
        .where(and(eq(listWishes.listId, id), onListNow))
        .get()!
      const owners = ownersOfList(db, id)
      return {
        token,
        title,
        wishes: total,
        owners: owners.map(owner => owner.name),
        // By id, not by name: a co-owner with the person's own name is still someone else.
        sharedWith: owners.filter(owner => owner.userId !== userId).map(owner => owner.name),
      }
    })
}

export function listMyLists(db: Db, userId: number): MyLists {
  const mine = db.select({ token: lists.token, title: lists.title }).from(lists)
    .innerJoin(listOwners, eq(listOwners.listId, lists.id))
    .where(and(eq(listOwners.userId, userId), isNull(lists.deletedAt)))
    .orderBy(lists.id)
    .all()
  const latest = db.select({ token: lists.token }).from(listWishes)
    .innerJoin(lists, eq(lists.id, listWishes.listId))
    .innerJoin(listOwners, eq(listOwners.listId, lists.id))
    .where(and(eq(listOwners.userId, userId), isNull(lists.deletedAt)))
    .groupBy(lists.id)
    .orderBy(desc(max(listWishes.addedAt)), desc(lists.id))
    .get()
  return { lists: mine, last: latest?.token ?? null }
}

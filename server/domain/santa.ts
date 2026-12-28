import { randomInt } from 'node:crypto'
import { and, asc, count, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm'
import { SANTA_MIN_MEMBERS, type SantaGroupRow, type SantaView } from '../../shared/schemas/santa'
import type { Db } from '../db/client'
import { listOwners, lists, santaGroups, santaMembers, users, wishOwners } from '../db/schema'
import { DomainError } from './errors'
import { areFriends } from './friends'
import { listMyLists, ownedListId } from './lists'
import { addNotice } from './notices'
import { newListToken } from './tokens'

// The name in `gives_to` is read for the member it belongs to and for nobody else, the person
// who runs the group included, so no answer of this file can be used to work out the rest of
// the draw.

export const SANTA_MAX_MEMBERS = 50
export const SANTA_MAX_GROUPS = 20

type Group = typeof santaGroups.$inferSelect

function findGroup(db: Db, token: string): Group {
  const group = db.select().from(santaGroups).where(eq(santaGroups.token, token)).get()
  if (!group) throw new DomainError('not_found')
  return group
}

function membersOf(db: Db, groupId: number) {
  return db.select({ userId: santaMembers.userId, name: users.displayName, imageFile: users.imageFile, listId: santaMembers.listId, givesTo: santaMembers.givesTo, joinedAt: santaMembers.joinedAt })
    .from(santaMembers)
    .innerJoin(users, eq(users.id, santaMembers.userId))
    .where(eq(santaMembers.groupId, groupId))
    .orderBy(asc(santaMembers.joinedAt), asc(sql`${santaMembers}.rowid`))
    .all()
}

const memberOf = (groupId: number, userId: number) => and(eq(santaMembers.groupId, groupId), eq(santaMembers.userId, userId))

type Member = ReturnType<typeof membersOf>[number]

const inDraw = (members: Member[], userId: number) =>
  members.some(member => (member.userId === userId && member.givesTo !== null) || member.givesTo === userId)

const anyName = (members: Member[]) => members.some(member => member.givesTo !== null)

/** Wiping only the name of whoever had drawn them would show the others who that was. */
function takeOut(db: Db, group: Group, members: Member[], memberId: number, silent?: number): void {
  const counted = inDraw(members, memberId)
  db.delete(santaMembers).where(memberOf(group.id, memberId)).run()
  if (!counted) return
  db.update(santaMembers).set({ givesTo: null }).where(eq(santaMembers.groupId, group.id)).run()
  for (const member of members) {
    if (member.userId === memberId || member.userId === silent) continue
    addNotice(db, { userId: member.userId, kind: 'santa_lapsed', actorId: memberId, title: group.title, santaGroupId: group.id })
  }
}

function assertGroupRoom(db: Db, userId: number): void {
  const { n } = db.select({ n: count() }).from(santaMembers).where(eq(santaMembers.userId, userId)).get()!
  if (n >= SANTA_MAX_GROUPS) throw new DomainError('santa_limit')
}

const chosenListId = (db: Db, userId: number, listToken: string | null) => (listToken === null ? null : ownedListId(db, userId, listToken))

function listOf(db: Db, userId: number, listId: number | null): { id: number, token: string, title: string } | null {
  if (listId === null) return null
  return db.select({ id: lists.id, token: lists.token, title: lists.title }).from(lists)
    .innerJoin(listOwners, eq(listOwners.listId, lists.id))
    .where(and(eq(lists.id, listId), eq(listOwners.userId, userId), isNull(lists.deletedAt)))
    .get() ?? null
}

export function createGroup(db: Db, userId: number, title: string, listToken: string | null): { token: string } {
  return db.transaction((tx) => {
    assertGroupRoom(tx, userId)
    const listId = chosenListId(tx, userId, listToken)
    const group = tx.insert(santaGroups).values({ token: newListToken(), title }).returning().get()
    tx.insert(santaMembers).values({ groupId: group.id, userId, listId }).run()
    return { token: group.token }
  }, { behavior: 'immediate' })
}

export function joinGroup(db: Db, userId: number, token: string, listToken: string | null): void {
  db.transaction((tx) => {
    const group = findGroup(tx, token)
    const members = membersOf(tx, group.id)
    if (members.some(member => member.userId === userId)) return
    if (members.length >= SANTA_MAX_MEMBERS) throw new DomainError('santa_full')
    assertGroupRoom(tx, userId)
    tx.insert(santaMembers).values({ groupId: group.id, userId, listId: chosenListId(tx, userId, listToken) }).run()
    const organiser = members[0]
    const kind = anyName(members) ? 'santa_joined_late' : 'santa_joined'
    if (organiser) addNotice(tx, { userId: organiser.userId, kind, actorId: userId, title: group.title, santaGroupId: group.id })
  }, { behavior: 'immediate' })
}

function asMember(db: Db, userId: number, token: string) {
  const group = findGroup(db, token)
  const members = membersOf(db, group.id)
  const index = members.findIndex(member => member.userId === userId)
  if (index === -1) throw new DomainError('not_found')
  return { group, members, organiser: index === 0 }
}

function asOrganiser(db: Db, userId: number, token: string) {
  const found = asMember(db, userId, token)
  if (!found.organiser) throw new DomainError('forbidden')
  return found
}

export function setGroupList(db: Db, userId: number, token: string, listToken: string | null): void {
  db.transaction((tx) => {
    const { group } = asMember(tx, userId, token)
    tx.update(santaMembers).set({ listId: chosenListId(tx, userId, listToken) }).where(memberOf(group.id, userId)).run()
  }, { behavior: 'immediate' })
}

export function renameGroup(db: Db, userId: number, token: string, title: string): void {
  db.transaction((tx) => {
    const { group } = asOrganiser(tx, userId, token)
    tx.update(santaGroups).set({ title }).where(eq(santaGroups.id, group.id)).run()
  }, { behavior: 'immediate' })
}

export function leaveGroup(db: Db, userId: number, token: string): void {
  db.transaction((tx) => {
    const { group, members } = asMember(tx, userId, token)
    if (members.length === 1) tx.delete(santaGroups).where(eq(santaGroups.id, group.id)).run()
    else takeOut(tx, group, members, userId)
  }, { behavior: 'immediate' })
}

export function removeMember(db: Db, userId: number, token: string, memberId: number): void {
  db.transaction((tx) => {
    const { group, members } = asOrganiser(tx, userId, token)
    if (!members.some(member => member.userId === memberId)) throw new DomainError('not_found')
    if (memberId === userId) throw new DomainError('forbidden')
    takeOut(tx, group, members, memberId, userId)
    addNotice(tx, { userId: memberId, kind: 'santa_removed', actorId: userId, title: group.title, santaGroupId: group.id })
  }, { behavior: 'immediate' })
}

export function deleteGroup(db: Db, userId: number, token: string): void {
  db.transaction((tx) => {
    const { group } = asOrganiser(tx, userId, token)
    tx.delete(santaGroups).where(eq(santaGroups.id, group.id)).run()
  }, { behavior: 'immediate' })
}

/**
 * A shuffle that leaves someone drawing themselves is thrown away whole and done again; mending
 * it by swapping two people would make some draws likelier than others.
 */
export function drawOrder(ids: number[]): number[] {
  if (ids.length < 2) throw new DomainError('santa_too_few')
  for (;;) {
    const drawn = [...ids]
    for (let i = drawn.length - 1; i > 0; i--) {
      const j = randomInt(i + 1)
      ;[drawn[i], drawn[j]] = [drawn[j]!, drawn[i]!]
    }
    if (drawn.every((id, index) => id !== ids[index])) return drawn
  }
}

/**
 * A redraw is a new draw of everyone: fitting the newcomer in would tell the member whose name
 * changed who the newcomer has. While everyone has a name there is no drawing again, or whoever
 * runs the group could draw until they liked their own.
 */
export function drawNames(db: Db, userId: number, token: string): void {
  db.transaction((tx) => {
    const { group, members } = asOrganiser(tx, userId, token)
    const again = group.drawnAt !== null
    if (again && members.every(member => member.givesTo !== null)) throw new DomainError('santa_drawn')
    if (members.length < SANTA_MIN_MEMBERS) throw new DomainError('santa_too_few')
    const ids = members.map(member => member.userId)
    const drawn = drawOrder(ids)
    ids.forEach((id, index) => {
      tx.update(santaMembers).set({ givesTo: drawn[index]! }).where(memberOf(group.id, id)).run()
    })
    tx.update(santaGroups).set({ drawnAt: new Date() }).where(eq(santaGroups.id, group.id)).run()
    for (const id of ids) {
      if (id !== userId) addNotice(tx, { userId: id, kind: again ? 'santa_redrawn' : 'santa_drawn', actorId: userId, title: group.title, santaGroupId: group.id })
    }
  }, { behavior: 'immediate' })
}

export function getGroup(db: Db, viewerId: number, token: string): SantaView | undefined {
  const group = db.select().from(santaGroups).where(eq(santaGroups.token, token)).get()
  if (!group) return undefined
  const members = membersOf(db, group.id)
  const me = members.find(member => member.userId === viewerId)
  const mine = listMyLists(db, viewerId)
  if (!me) {
    return {
      role: 'guest',
      title: group.title,
      organiser: members[0]?.name ?? '',
      members: members.length,
      state: members.length >= SANTA_MAX_MEMBERS ? 'full' : anyName(members) ? 'drawn' : 'open',
      mine,
    }
  }
  const pictureOf = (member: { userId: number, imageFile: string | null }) =>
    member.imageFile && areFriends(db, viewerId, member.userId) ? `/uploads/${member.imageFile}` : null
  const putIn = (member: { userId: number, listId: number | null }) => {
    const list = listOf(db, member.userId, member.listId)
    return list && { token: list.token, title: list.title }
  }
  const drawn = group.drawnAt !== null
  const lapsed = drawn && !anyName(members)
  const drew = me.givesTo === null ? undefined : members.find(member => member.userId === me.givesTo)
  const waits = !drawn || me.givesTo !== null ? null : lapsed ? 'lapsed' : me.joinedAt.getTime() >= group.drawnAt!.getTime() ? 'late' : 'gone'
  return {
    role: 'member',
    token: group.token,
    title: group.title,
    drawn,
    lapsed,
    organiser: members[0]!.userId === viewerId,
    members: members.map((member, index) => ({
      id: member.userId,
      name: member.name,
      picture: pictureOf(member),
      you: member.userId === viewerId,
      organiser: index === 0,
      list: putIn(member),
      waiting: drawn && !lapsed && member.givesTo === null,
    })),
    lists: mine.lists,
    list: listOf(db, viewerId, me.listId)?.token ?? null,
    pick: drew ? { id: drew.userId, name: drew.name, picture: pictureOf(drew), list: putIn(drew) } : null,
    waits,
  }
}

export function listGroups(db: Db, userId: number): SantaGroupRow[] {
  return db.select({ group: santaGroups }).from(santaMembers)
    .innerJoin(santaGroups, eq(santaGroups.id, santaMembers.groupId))
    .where(eq(santaMembers.userId, userId))
    .orderBy(desc(santaMembers.joinedAt), desc(santaGroups.id))
    .all()
    .map(({ group }) => {
      const members = membersOf(db, group.id)
      const drawn = group.drawnAt !== null
      return {
        token: group.token,
        title: group.title,
        members: members.length,
        drawn,
        again: drawn && members.some(member => member.givesTo === null),
        organiser: members[0]?.userId === userId,
      }
    })
}

export function listGroupLists(db: Db, userId: number): { id: number, token: string, title: string, groups: string[] }[] {
  const own = new Set(db.select({ listId: listOwners.listId }).from(listOwners).where(eq(listOwners.userId, userId)).all().map(row => row.listId))
  const groups = db.select({ group: santaGroups }).from(santaMembers)
    .innerJoin(santaGroups, eq(santaGroups.id, santaMembers.groupId))
    .where(eq(santaMembers.userId, userId))
    .orderBy(desc(santaMembers.joinedAt), desc(santaGroups.id))
    .all()
  const found = new Map<number, { id: number, token: string, title: string, groups: string[] }>()
  for (const { group } of groups) {
    for (const member of membersOf(db, group.id)) {
      const list = member.userId === userId ? null : listOf(db, member.userId, member.listId)
      if (!list || own.has(list.id)) continue
      const entry = found.get(list.id) ?? { ...list, groups: [] }
      if (!entry.groups.includes(group.title)) entry.groups.push(group.title)
      found.set(list.id, entry)
    }
  }
  return [...found.values()]
}

export function groupListIds(db: Db, userId: number): Set<number> {
  return new Set(listGroupLists(db, userId).map(list => list.id))
}

const drawnBy = (userId: number) => and(eq(santaMembers.userId, userId), isNotNull(santaMembers.givesTo))

/**
 * Whom this person drew: the group it was in, and the list that person put in it. Like every
 * read of `givesTo`, only for the person themselves.
 */
export function listDrawn(db: Db, userId: number): { id: number, name: string, list: { id: number, token: string, title: string } | null }[] {
  return db.select({ groupId: santaMembers.groupId, givesTo: santaMembers.givesTo })
    .from(santaMembers)
    .innerJoin(santaGroups, eq(santaGroups.id, santaMembers.groupId))
    .where(drawnBy(userId))
    .orderBy(desc(santaMembers.joinedAt), desc(santaGroups.id))
    .all()
    .flatMap(({ groupId, givesTo }) => {
      const drew = membersOf(db, groupId).find(member => member.userId === givesTo)
      return drew ? [{ id: drew.userId, name: drew.name, list: listOf(db, drew.userId, drew.listId) }] : []
    })
}

export function drewAnOwnerOf(db: Db, userId: number, wishId: number): boolean {
  return db.select({ userId: wishOwners.userId }).from(santaMembers)
    .innerJoin(wishOwners, eq(wishOwners.userId, santaMembers.givesTo))
    .where(and(drawnBy(userId), eq(wishOwners.wishId, wishId)))
    .get() !== undefined
}

export function drawnOwnersOf(db: Db, userId: number, listToken: string): string[] {
  const drew = new Set(db.select({ givesTo: santaMembers.givesTo }).from(santaMembers).where(drawnBy(userId)).all().map(row => row.givesTo))
  if (drew.size === 0) return []
  return db.select({ userId: listOwners.userId, name: users.displayName }).from(listOwners)
    .innerJoin(lists, eq(lists.id, listOwners.listId))
    .innerJoin(users, eq(users.id, listOwners.userId))
    .where(and(eq(lists.token, listToken), isNull(lists.deletedAt)))
    .orderBy(asc(listOwners.addedAt), asc(listOwners.userId))
    .all()
    .filter(owner => drew.has(owner.userId))
    .map(owner => owner.name)
}

export function leaveEveryGroup(db: Db, userId: number): void {
  const mine = db.select({ groupId: santaMembers.groupId, givesTo: santaMembers.givesTo }).from(santaMembers)
    .where(eq(santaMembers.userId, userId)).all()
  for (const { groupId, givesTo } of mine) {
    const giver = db.select({ userId: santaMembers.userId }).from(santaMembers)
      .where(and(eq(santaMembers.groupId, groupId), eq(santaMembers.givesTo, userId))).get()
    if (giver) {
      db.update(santaMembers).set({ givesTo: givesTo === giver.userId ? null : givesTo }).where(memberOf(groupId, giver.userId)).run()
    }
    db.delete(santaMembers).where(memberOf(groupId, userId)).run()
    const { left } = db.select({ left: count() }).from(santaMembers).where(eq(santaMembers.groupId, groupId)).get()!
    if (left === 0) db.delete(santaGroups).where(eq(santaGroups.id, groupId)).run()
  }
}

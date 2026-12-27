import { and, asc, eq, inArray, min, ne } from 'drizzle-orm'
import type { AnonWish, BuyerWish, ListView, OwnerWish, WishView } from '../../shared/schemas/list'
import { keptForBuyers, leftListAt } from '../../shared/utils/kept-for-buyers'
import type { Db } from '../db/client'
import { listOldTokens, listOwners, listSections, lists, listWishes, notes, purchases, users, wishOwners, wishes } from '../db/schema'
import { inListOrder, onListNow } from './placement'
import { livePublicWishes, toPublicWish } from './public-wishes'
import { receivedCounts, receivedOf } from './received'
import { sectionsOf } from './sections'
import { mayUnlink } from './sharing'

// The one place that decides what a viewer gets for each wish on a list. The page renders what
// comes back and nothing else, so anything an owner must not learn has to stay out of here.

type WishRow = typeof wishes.$inferSelect

type Placed = { wish: WishRow, section: number | null }

type Joint = { owners: { id: number, name: string }[], elsewhere: boolean }

function jointDetails(db: Db, listId: number, wishIds: number[]): (wishId: number) => Joint {
  if (wishIds.length === 0) return () => ({ owners: [], elsewhere: false })
  const owners = db.select({ wishId: wishOwners.wishId, id: wishOwners.userId, name: users.displayName }).from(wishOwners)
    .innerJoin(users, eq(users.id, wishOwners.userId))
    .where(inArray(wishOwners.wishId, wishIds))
    .all()
  const standings = db.select({ wishId: listWishes.wishId, userId: listOwners.userId, lowest: min(listWishes.joinOrder) })
    .from(listWishes)
    .innerJoin(wishes, eq(wishes.id, listWishes.wishId))
    .innerJoin(lists, eq(lists.id, listWishes.listId))
    .innerJoin(listOwners, eq(listOwners.listId, lists.id))
    .where(and(inArray(listWishes.wishId, wishIds), onListNow))
    .groupBy(listWishes.wishId, listOwners.userId)
    .all()
  const elsewhere = new Set(db.selectDistinct({ wishId: listWishes.wishId }).from(listWishes)
    .innerJoin(wishes, eq(wishes.id, listWishes.wishId))
    .innerJoin(lists, eq(lists.id, listWishes.listId))
    .where(and(inArray(listWishes.wishId, wishIds), ne(listWishes.listId, listId), onListNow))
    .all()
    .map(row => row.wishId))

  const standing = (wishId: number, userId: number) =>
    standings.find(row => row.wishId === wishId && row.userId === userId)?.lowest ?? Number.POSITIVE_INFINITY
  return wishId => ({
    owners: owners
      .filter(owner => owner.wishId === wishId)
      .sort((a, b) => standing(wishId, a.id) - standing(wishId, b.id) || a.id - b.id)
      .map(({ id, name }) => ({ id, name })),
    elsewhere: elsewhere.has(wishId),
  })
}

function namesBeyondList(joint: (wishId: number) => Joint, listOwnerIds: Set<number>, viewerId: number | null) {
  return (wishId: number) => joint(wishId).owners
    .filter(owner => !listOwnerIds.has(owner.id) && owner.id !== viewerId)
    .map(owner => owner.name)
}

function anonWishes(db: Db, listId: number, listOwnerIds: Set<number>): AnonWish[] {
  const live = livePublicWishes(db, listId)
  const sharedWith = namesBeyondList(jointDetails(db, listId, live.map(({ wish }) => wish.id)), listOwnerIds, null)
  return live.map(({ wish, section }) => ({ ...wish, role: 'anon', sharedWith: sharedWith(wish.id), section }))
}

function ownerWishes(
  db: Db,
  rows: Placed[],
  viewerId: number,
  joint: (wishId: number) => Joint,
  sharedWith: (wishId: number) => string[],
): OwnerWish[] {
  if (rows.length === 0) return []
  const own = db.select({ wishId: purchases.wishId, quantity: purchases.quantity }).from(purchases)
    .where(and(eq(purchases.userId, viewerId), inArray(purchases.wishId, rows.map(({ wish }) => wish.id))))
    .all()
  const got = receivedOf(db, viewerId, rows.map(({ wish }) => wish.id))
  return rows.map(({ wish: row, section }) => {
    const { owners, elsewhere } = joint(row.id)
    return {
      ...toPublicWish(row),
      role: 'owner',
      section,
      mine: (got.get(row.id) ?? []).reduce((sum, gift) => sum + gift.quantity, 0),
      got: got.get(row.id) ?? [],
      gives: own.find(p => p.wishId === row.id)?.quantity ?? 0,
      sharedWith: sharedWith(row.id),
      coOwners: owners
        .filter(owner => owner.id !== viewerId)
        .map(owner => ({ ...owner, canUnlink: mayUnlink(db, row.id, viewerId, owner.id) })),
      alsoElsewhere: elsewhere,
    }
  })
}

function buyerWishes(
  db: Db,
  rows: (Placed & { removed: boolean })[],
  viewerId: number,
  sharedWith: (wishId: number) => string[],
): BuyerWish[] {
  if (rows.length === 0) return []
  const ids = rows.map(row => row.wish.id)
  const bought = db
    .select({ wishId: purchases.wishId, userId: purchases.userId, name: users.displayName, quantity: purchases.quantity, anonymous: purchases.anonymous, giveOn: purchases.giveOn, givenQuantity: purchases.givenQuantity })
    .from(purchases)
    .innerJoin(users, eq(users.id, purchases.userId))
    .where(inArray(purchases.wishId, ids))
    .orderBy(asc(purchases.createdAt), asc(purchases.id))
    .all()
  const written = db
    .select({ id: notes.id, wishId: notes.wishId, userId: notes.userId, author: users.displayName, body: notes.body, createdAt: notes.createdAt, editedAt: notes.editedAt })
    .from(notes)
    .leftJoin(users, eq(users.id, notes.userId))
    .where(inArray(notes.wishId, ids))
    .orderBy(asc(notes.createdAt), asc(notes.id))
    .all()

  const received = receivedCounts(db, ids)
  return rows.flatMap(({ wish: row, section, removed }) => {
    const wishPurchases = bought.filter(p => p.wishId === row.id)
    const own = wishPurchases.find(p => p.userId === viewerId)
    if (removed && !wishPurchases.some(p => p.userId === viewerId)) return []
    return [{
      ...toPublicWish(row),
      role: 'buyer',
      sharedWith: sharedWith(row.id),
      section,
      removed,
      bought: wishPurchases.reduce((sum, p) => sum + p.quantity, 0),
      mine: own?.quantity ?? 0,
      received: received.get(row.id) ?? 0,
      giveOn: own?.giveOn ?? null,
      given: own !== undefined && own.givenQuantity >= own.quantity,
      // A buyer who stays anonymous is "someone" to the others; the name never leaves the server.
      purchases: wishPurchases.map((p) => {
        const mine = p.userId === viewerId
        return { name: p.anonymous && !mine ? null : p.name, quantity: p.quantity, mine, anonymous: p.anonymous }
      }),
      notes: written.filter(n => n.wishId === row.id).map(n => ({
        id: n.id,
        author: n.author,
        body: n.body,
        createdAt: n.createdAt.toISOString(),
        mine: n.userId === viewerId,
        edited: n.editedAt !== null,
      })),
    }]
  })
}

export function getListView(db: Db, token: string, viewerId: number | null): ListView | undefined {
  const list = db.select().from(lists).where(eq(lists.token, token)).get()
  if (!list) return undefined

  const owners = db.select({ userId: listOwners.userId, name: users.displayName }).from(listOwners)
    .innerJoin(users, eq(users.id, listOwners.userId))
    .where(eq(listOwners.listId, list.id))
    .orderBy(asc(listOwners.addedAt), asc(listOwners.userId))
    .all()
  const viewerOwnsList = viewerId !== null && owners.some(owner => owner.userId === viewerId)
  const deleted = list.deletedAt !== null
  if (deleted && (viewerId === null || viewerOwnsList)) return undefined

  const note = deleted ? null : list.note
  const sections = deleted ? [] : sectionsOf(db, list.id)
  const view = { token: list.token, title: list.title, note, owners: owners.map(owner => owner.name), viewerOwnsList, deleted, old: false, sections }
  const listOwnerIds = new Set(owners.map(owner => owner.userId))
  if (viewerId === null) return { ...view, wishes: anonWishes(db, list.id, listOwnerIds) }

  const rows = inListOrder(db.select({ wish: wishes, section: listSections.id, removedAt: listWishes.removedAt, clearedAt: listWishes.clearedAt, ownerId: wishOwners.userId }).from(listWishes)
    .innerJoin(wishes, eq(wishes.id, listWishes.wishId))
    .leftJoin(wishOwners, and(eq(wishOwners.wishId, wishes.id), eq(wishOwners.userId, viewerId)))
    .where(eq(listWishes.listId, list.id))
    .$dynamic())
    .all()
    .map((row) => {
      const leftAt = leftListAt(row.removedAt, row.wish.deletedAt, list.deletedAt)
      const section = deleted ? null : row.section
      return { wish: row.wish, section, owns: row.ownerId !== null, live: leftAt === null, leftAt, clearedAt: row.clearedAt }
    })
  const owned = rows.filter(row => row.live && row.owns)
  // Buyer rows go only to someone who owns neither the wish nor the list, so a wish that left the
  // list reads the same to both kinds of owner whatever buyers did.
  const now = new Date()
  const forBuyers = rows
    .filter(row => !row.owns && !viewerOwnsList && (row.leftAt === null || keptForBuyers(row.leftAt, row.clearedAt, now)))
    .map(row => ({ wish: row.wish, section: row.section, removed: !row.live }))

  const joint = jointDetails(db, list.id, [...owned.map(row => row.wish.id), ...forBuyers.map(row => row.wish.id)])
  const sharedWith = namesBeyondList(joint, listOwnerIds, viewerId)

  const byId = new Map<number, WishView>()
  for (const wish of ownerWishes(db, owned, viewerId, joint, sharedWith)) byId.set(wish.id, wish)
  for (const wish of buyerWishes(db, forBuyers, viewerId, sharedWith)) byId.set(wish.id, wish)
  return { ...view, wishes: rows.flatMap(row => byId.get(row.wish.id) ?? []) }
}

export function oldLinkView(db: Db, token: string, viewerId: number | null): ListView | { movedTo: string } | undefined {
  if (viewerId === null) return undefined
  const list = db.select({ list: lists }).from(listOldTokens)
    .innerJoin(lists, eq(lists.id, listOldTokens.listId))
    .where(eq(listOldTokens.token, token))
    .get()?.list
  if (!list) return undefined

  const owns = db.select({ userId: listOwners.userId }).from(listOwners)
    .where(and(eq(listOwners.listId, list.id), eq(listOwners.userId, viewerId))).get() !== undefined
  if (owns) return list.deletedAt === null ? { movedTo: list.token } : undefined

  const now = new Date()
  const given = db.select({ wish: wishes, removedAt: listWishes.removedAt, clearedAt: listWishes.clearedAt, name: users.displayName, quantity: purchases.quantity, anonymous: purchases.anonymous, giveOn: purchases.giveOn, givenQuantity: purchases.givenQuantity })
    .from(listWishes)
    .innerJoin(wishes, eq(wishes.id, listWishes.wishId))
    .innerJoin(purchases, and(eq(purchases.wishId, wishes.id), eq(purchases.userId, viewerId)))
    .innerJoin(users, eq(users.id, purchases.userId))
    .where(eq(listWishes.listId, list.id))
    .orderBy(asc(listWishes.position), asc(wishes.createdAt), asc(wishes.id))
    .all()
    .filter((row) => {
      const leftAt = leftListAt(row.removedAt, row.wish.deletedAt, list.deletedAt)
      return leftAt === null || keptForBuyers(leftAt, row.clearedAt, now)
    })
  if (given.length === 0) return undefined

  return {
    token,
    title: list.title,
    note: null,
    owners: [],
    viewerOwnsList: false,
    deleted: false,
    old: true,
    sections: [],
    wishes: given.map(({ wish, name, quantity, anonymous, giveOn, givenQuantity }): BuyerWish => ({
      ...toPublicWish(wish),
      role: 'buyer',
      sharedWith: [],
      section: null,
      removed: true,
      bought: quantity,
      mine: quantity,
      received: 0,
      giveOn,
      given: givenQuantity >= quantity,
      purchases: [{ name, quantity, mine: true, anonymous }],
      notes: [],
    })),
  }
}

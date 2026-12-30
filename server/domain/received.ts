import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import type { ReceivedInput, ReceivedPatchInput } from '../../shared/schemas/input'
import type { ReceivedGift } from '../../shared/schemas/list'
import { dayOf } from '../../shared/utils/day'
import { plain } from '../../shared/utils/giving'
import type { Db } from '../db/client'
import { received, users, wishes, wishOwners } from '../db/schema'
import { DomainError } from './errors'
import { dropReminder, remindedAlready } from './gift-reminders'

// What people got. A person's rows are read for that person alone. The owners of a joint wish got
// it together: each has rows of their own, kept the same by `together`. The one thing that leaves
// here for others is how many of a wish its owners got, for whoever would still buy it. Who
// ticked what is not read here: what an owner may know of it is handed in.

export const RECEIVED_MAX = 1000

type Row = typeof received.$inferSelect

const newest = [desc(received.createdAt), desc(sql`${received}.rowid`)]

export type NewReceived = Pick<Row, 'userId' | 'wishId' | 'title' | 'quantity' | 'receivedOn'> & Partial<Pick<Row, 'fromUserId' | 'fromName' | 'useBy' | 'usedAt' | 'note' | 'remindedFor' | 'byDate' | 'createdAt'>>

const joined = (db: Db) => db.select({ row: received, name: users.displayName, image: wishes.imageFile, asked: wishes.quantity }).from(received)
  .leftJoin(users, eq(users.id, received.fromUserId))
  .leftJoin(wishes, eq(wishes.id, received.wishId))

type Joined = { row: Row, name: string | null, image: string | null, asked: number | null }

/** Nothing is written with it yet, so it can become part of another gift of the same wish. */
export const isOpen = (row: Row) => row.fromUserId === null && row.fromName === null && row.useBy === null && row.usedAt === null && row.note === null && !row.byDate

const MOST = 999

/** How many of the wish this gift can be: what is still open or not in yet can be of the same giver. */
function mostOf({ row, asked }: Joined, ofWish: Row[]): number {
  if (row.wishId === null) return row.quantity
  const others = ofWish.filter(other => other.id !== row.id && !isOpen(other)).reduce((sum, other) => sum + other.quantity, 0)
  return Math.max(row.quantity, (asked ?? MOST) - others)
}

function toGifts(all: Joined[]): ReceivedGift[] {
  const ofWish = Map.groupBy(all.map(one => one.row), row => row.wishId)
  return all.map(one => toGift(one, mostOf(one, ofWish.get(one.row.wishId)!)))
}

const toGift = ({ row, name, image }: Joined, most: number): ReceivedGift => ({
  id: row.id,
  title: row.title,
  image: image ? `/uploads/${image}` : null,
  from: name ?? row.fromName,
  quantity: row.quantity,
  most,
  receivedOn: row.receivedOn,
  useBy: row.useBy,
  used: row.usedAt !== null,
  note: row.note,
  detailed: row.fromName !== null || row.useBy !== null || row.usedAt !== null || row.note !== null || row.byDate
    || (row.receivedOn !== null && row.receivedOn !== dayOf(row.createdAt)),
})

export function listReceived(db: Db, userId: number): ReceivedGift[] {
  return toGifts(joined(db).where(eq(received.userId, userId)).orderBy(...newest).all())
}

/** Who gave them something before, the latest first. */
export function receivedNames(db: Db, userId: number): string[] {
  return [...new Set(listReceived(db, userId).flatMap(gift => gift.from ?? []))]
}

/** One person's own rows for these wishes, the newest first. */
export function receivedOf(db: Db, userId: number, wishIds: number[]): Map<number, ReceivedGift[]> {
  const of = new Map<number, ReceivedGift[]>()
  if (wishIds.length === 0) return of
  const rows = joined(db).where(and(eq(received.userId, userId), inArray(received.wishId, wishIds))).orderBy(...newest).all()
  for (const [wishId, some] of Map.groupBy(rows, one => one.row.wishId!)) of.set(wishId, toGifts(some))
  return of
}

/**
 * How many of each wish were got, for its buyers. The owners of a joint wish each have a row for
 * the same things, so the highest count is taken and they are not added up.
 */
export function receivedCounts(db: Db, wishIds: number[]): Map<number, number> {
  const most = new Map<number, number>()
  if (wishIds.length === 0) return most
  const sums = db.select({ wishId: received.wishId, sum: sql<number>`sum(${received.quantity})` }).from(received)
    .innerJoin(wishOwners, and(eq(wishOwners.wishId, received.wishId), eq(wishOwners.userId, received.userId)))
    .where(inArray(received.wishId, wishIds))
    .groupBy(received.wishId, received.userId)
    .all()
  for (const { wishId, sum } of sums) most.set(wishId!, Math.max(most.get(wishId!) ?? 0, sum))
  return most
}

/** The wishes of which everything that was asked for is in: other people no longer see them on a list. */
export function allReceived(db: Db, rows: { id: number, quantity: number | null }[]): Set<number> {
  const got = receivedCounts(db, rows.map(row => row.id))
  return new Set(rows.filter(row => row.quantity !== null && (got.get(row.id) ?? 0) >= row.quantity).map(row => row.id))
}

export function receivedRows(db: Db, userId: number, wishId: number): Row[] {
  return db.select().from(received).where(and(eq(received.userId, userId), eq(received.wishId, wishId))).orderBy(...newest).all()
}

export function insertReceived(db: Db, row: NewReceived): void {
  db.insert(received).values(row).run()
}

/** A row for each: until someone says who gave them, nothing tells that they belong together. */
export function insertEach(db: Db, row: Omit<NewReceived, 'quantity'>, count: number): void {
  assertReceivedRoom(db, row.userId, count)
  db.insert(received).values(Array.from({ length: count }, () => ({ ...row, quantity: 1 }))).run()
}

/**
 * Does something to what one owner got of a wish, and then the same to what its other owners got.
 * Only what is new or what they have too: what someone got before another became an owner stays
 * theirs alone, so linking a wish shows nothing of it. Whoever gave it isn't given it back.
 */
export function together<T>(tx: Db, userId: number, wishId: number | null, work: () => T): T {
  if (wishId === null) return work()
  const before = receivedRows(tx, userId, wishId)
  const result = work()
  const owners = tx.select({ userId: wishOwners.userId }).from(wishOwners).where(eq(wishOwners.wishId, wishId)).all().map(row => row.userId)
  if (!owners.includes(userId)) return result
  const after = receivedRows(tx, userId, wishId)
  const kept = new Set(after.map(row => row.twin))
  const had = new Set(before.map(row => row.twin))
  const fresh = new Set(after.flatMap(row => had.has(row.twin) ? [] : [row.twin]))
  const gone = before.flatMap(row => row.twin !== null && !kept.has(row.twin) ? [row.twin] : [])
  for (const other of owners) if (other !== userId) giveSame(tx, other, wishId, after, gone, fresh)
  return result
}

function giveSame(tx: Db, userId: number, wishId: number, rows: Row[], gone: string[], fresh: Set<string | null>): void {
  const theirs = new Map(receivedRows(tx, userId, wishId).map(row => [row.twin, row]))
  for (const twin of gone) {
    const row = theirs.get(twin)
    if (row) tx.delete(received).where(eq(received.id, row.id)).run()
  }
  // Oldest first, so the newest stays on top.
  for (const { id: _, userId: __, ...same } of rows.toReversed()) {
    const row = theirs.get(same.twin)
    if (same.fromUserId === userId) {
      if (row) tx.delete(received).where(eq(received.id, row.id)).run()
      continue
    }
    if (!row) {
      if (!fresh.has(same.twin)) continue
      tx.insert(received).values({ ...same, userId }).run()
      continue
    }
    if (same.usedAt !== null || same.useBy !== row.useBy) dropReminder(tx, row.id)
    tx.update(received).set(same).where(eq(received.id, row.id)).run()
  }
}

/** Takes this many off, from the newest row on. */
export function lowerReceived(db: Db, rows: Row[], count: number): void {
  for (const row of rows) {
    if (count <= 0) return
    if (row.quantity <= count) db.delete(received).where(eq(received.id, row.id)).run()
    else db.update(received).set({ quantity: row.quantity - count }).where(eq(received.id, row.id)).run()
    count -= row.quantity
  }
}

/**
 * What one person gave of a wish on one day is one gift, however it was written down. A gift
 * with another last day, or that was used already, stays apart. So do gifts that each have a note of
 * their own: one without goes into the one that has it. `keep` is the row someone is working in,
 * which the others go into.
 */
function joinAlike(tx: Db, userId: number, wishId: number, keep?: string): void {
  const rows = joined(tx).where(and(eq(received.userId, userId), eq(received.wishId, wishId))).orderBy(...newest).all()
    .flatMap(({ row, name }) => {
      const from = name ?? row.fromName
      return from === null ? [] : [{ row, key: JSON.stringify([plain(from), row.receivedOn, row.useBy, row.usedAt !== null]) }]
    })
  const gifts = [...Map.groupBy(rows, one => one.key).values()].flatMap((alike) => {
    const written = new Set(alike.flatMap(({ row }) => row.note ?? []))
    return written.size > 1 ? [...Map.groupBy(alike, one => one.row.note).values()] : [alike]
  })
  for (const alike of gifts) {
    if (alike.length < 2) continue
    const all = alike.map(({ row }) => row)
    const kept = all.find(row => row.id === keep) ?? all.at(-1)!
    const account = kept.fromUserId ?? all.find(row => row.fromUserId !== null)?.fromUserId ?? null
    tx.delete(received).where(inArray(received.id, all.filter(row => row !== kept).map(row => row.id))).run()
    tx.update(received).set({
      quantity: all.reduce((sum, row) => sum + row.quantity, 0),
      byDate: all.some(row => row.byDate),
      note: all.find(row => row.note !== null)?.note ?? null,
      remindedFor: all.find(row => row.remindedFor === kept.useBy)?.remindedFor ?? null,
      ...(account === null ? {} : { fromUserId: account, fromName: null }),
    }).where(eq(received.id, kept.id)).run()
  }
}

/**
 * The giver's day has passed. What the owner already checked off is this gift, if they left open
 * who it was from or named this giver, so that row is filled in and none is added. An owner who
 * has all they asked for keeps it as they wrote it.
 */
export function receiveGiven(
  db: Db,
  owner: number,
  wish: { id: number, title: string, quantity: number | null },
  gift: { giver: { id: number, name: string }, quantity: number, day: string },
): void {
  const { giver, day } = gift
  const rows = receivedRows(db, owner, wish.id)
  const have = rows.reduce((sum, row) => sum + row.quantity, 0)
  const theirs = (row: Row) => row.fromUserId === giver.id || (row.fromName !== null && plain(row.fromName) === plain(giver.name))
  const open = (row: Row) => row.fromUserId === null && row.fromName === null
  const known = rows.filter(row => !row.byDate)
  const from = { fromUserId: giver.id, fromName: null }

  let left = gift.quantity
  for (const row of [...known.filter(theirs), ...known.filter(open)]) {
    if (left <= 0) break
    const filled = { ...from, receivedOn: row.receivedOn ?? day, byDate: true }
    if (row.quantity <= left) {
      db.update(received).set(filled).where(eq(received.id, row.id)).run()
    }
    else {
      db.update(received).set({ quantity: row.quantity - left }).where(eq(received.id, row.id)).run()
      insertReceived(db, { userId: owner, wishId: wish.id, title: row.title, quantity: left, useBy: row.useBy, usedAt: row.usedAt, note: row.note, remindedFor: row.remindedFor, ...filled })
    }
    left -= row.quantity
  }
  if (wish.quantity !== null) left = Math.min(left, wish.quantity - have)
  if (left > 0) insertReceived(db, { userId: owner, wishId: wish.id, title: wish.title, quantity: left, receivedOn: day, byDate: true, ...from })
  joinAlike(db, owner, wish.id)
}

/** Someone who is unlinked goes on with a copy of the wish: what they got goes along. */
export function moveReceived(db: Db, userId: number, fromWish: number, toWish: number): void {
  db.update(received).set({ wishId: toWish }).where(and(eq(received.userId, userId), eq(received.wishId, fromWish))).run()
}

function mine(db: Db, userId: number, id: string): Joined {
  const found = joined(db).where(and(eq(received.id, id), eq(received.userId, userId))).get()
  if (!found) throw new DomainError('not_found')
  return found
}

export function assertReceivedRoom(db: Db, userId: number, adding = 1): void {
  const { count } = db.select({ count: sql<number>`count(*)` }).from(received).where(eq(received.userId, userId)).get()!
  if (count + adding > RECEIVED_MAX) throw new DomainError('received_limit')
}

export function addReceived(db: Db, userId: number, input: ReceivedInput, now = new Date()): ReceivedGift {
  return db.transaction((tx) => {
    assertReceivedRoom(tx, userId)
    const { id } = tx.insert(received).values({
      userId, title: input.title, fromName: input.from, receivedOn: input.receivedOn, useBy: input.useBy, note: input.note, remindedFor: remindedAlready(input.useBy ?? null, now),
    }).returning({ id: received.id }).get()
    return toGifts([mine(tx, userId, id)])[0]!
  }, { behavior: 'immediate' })
}

export function changeReceived(db: Db, userId: number, id: string, change: ReceivedPatchInput, now = new Date()): void {
  db.transaction((tx) => {
    const one = mine(tx, userId, id)
    together(tx, userId, one.row.wishId, () => changeOne(tx, one, change, now))
  }, { behavior: 'immediate' })
}

function changeOne(tx: Db, one: Joined, change: ReceivedPatchInput, now: Date): void {
  const { row, name } = one
  const { id, userId } = row
  if (change.quantity !== undefined) setQuantity(tx, one, change.quantity)
  const set: Partial<Row> = {}
  // The name of an account that comes back as it was stays that account's.
  if (change.from !== undefined && !(name !== null && change.from === name)) Object.assign(set, { fromUserId: null, fromName: change.from })
  if (change.receivedOn !== undefined) set.receivedOn = change.receivedOn
  if (change.useBy !== undefined && change.useBy !== row.useBy) Object.assign(set, { useBy: change.useBy, remindedFor: remindedAlready(change.useBy, now) })
  if (change.used !== undefined) set.usedAt = change.used ? row.usedAt ?? now : null
  if (change.note !== undefined) set.note = change.note
  if (set.useBy !== undefined || change.used) dropReminder(tx, id)
  if (Object.keys(set).length > 0) tx.update(received).set(set).where(eq(received.id, id)).run()
  if (row.wishId !== null) joinAlike(tx, userId, row.wishId, id)
}

/**
 * Says how many one giver gave. More takes from what is still open, then counts as newly got;
 * fewer leaves the rest open, for whoever gave that. Nothing goes back to the wish here.
 */
function setQuantity(tx: Db, { row, asked }: Joined, quantity: number): void {
  if (quantity === row.quantity) return
  const ofWish = row.wishId === null ? [row] : receivedRows(tx, row.userId, row.wishId)
  if (quantity > mostOf({ row, asked, name: null, image: null }, ofWish)) throw new DomainError('quantity_exceeded')
  if (quantity > row.quantity) lowerReceived(tx, ofWish.filter(other => other.id !== row.id && isOpen(other)), quantity - row.quantity)
  else insertEach(tx, { userId: row.userId, wishId: row.wishId, title: row.title, receivedOn: row.receivedOn, createdAt: row.createdAt }, row.quantity - quantity)
  tx.update(received).set({ quantity }).where(eq(received.id, row.id)).run()
}

/** Takes one off a gift of several, which keeps what is written with it. The last one takes the gift along. */
export function deleteOneReceived(db: Db, userId: number, id: string): void {
  db.transaction((tx) => {
    const { row } = mine(tx, userId, id)
    together(tx, userId, row.wishId, () => lowerReceived(tx, [row], 1))
  }, { behavior: 'immediate' })
}

export function deleteReceived(db: Db, userId: number, id: string): void {
  db.transaction((tx) => {
    const { row } = mine(tx, userId, id)
    together(tx, userId, row.wishId, () => tx.delete(received).where(eq(received.id, id)).run())
  }, { behavior: 'immediate' })
}

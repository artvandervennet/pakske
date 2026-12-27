import { and, eq, isNotNull, isNull, lte, notExists, or, sql } from 'drizzle-orm'
import { KEPT_FOR_BUYERS_DAYS } from '../../shared/utils/kept-for-buyers'
import type { Db } from '../db/client'
import { friendLinks, ideas, invites, linkChanges, listOwners, lists, listWishes, users, wishLinks, wishes } from '../db/schema'
import { removeList } from './lists'
import { unusedImages } from './undo'

const DAY = 24 * 60 * 60 * 1000

export const CLOSED_LINK_DAYS = 30

export function purge(db: Db, now = new Date()): { unused: string[] } {
  return db.transaction((tx) => {
    const nobodys = tx.select({ id: lists.id }).from(lists)
      .leftJoin(listOwners, eq(listOwners.listId, lists.id))
      .where(and(isNull(lists.deletedAt), isNull(listOwners.userId)))
      .all()
    for (const { id } of nobodys) removeList(tx, id)

    const kept = new Date(now.getTime() - KEPT_FOR_BUYERS_DAYS * DAY)
    // An idea goes with its list, and nothing else points at its photo.
    const ideaPictures = tx.select({ file: ideas.imageFile }).from(ideas)
      .innerJoin(lists, eq(lists.id, ideas.listId))
      .where(and(lte(lists.deletedAt, kept), isNotNull(ideas.imageFile)))
      .all()
      .map(row => row.file!)
    tx.delete(lists).where(lte(lists.deletedAt, kept)).run()

    const placed = tx.select({ one: sql`1` }).from(listWishes).where(eq(listWishes.wishId, wishes.id))
    const gone = or(lte(wishes.deletedAt, kept), notExists(placed))
    const pictures = tx.select({ file: wishes.imageFile }).from(wishes).where(and(gone, isNotNull(wishes.imageFile))).all()
      .map(row => row.file)
    const remembered = tx.select({ before: linkChanges.before }).from(linkChanges)
      .innerJoin(wishLinks, eq(wishLinks.id, linkChanges.linkId))
      .innerJoin(wishes, eq(wishes.id, wishLinks.wishId))
      .where(and(gone, eq(linkChanges.field, 'imageFile')))
      .all()
      .map(row => JSON.parse(row.before) as string | null)
    tx.delete(wishes).where(gone).run()

    const closed = new Date(now.getTime() - CLOSED_LINK_DAYS * DAY)
    tx.delete(invites).where(or(lte(invites.expiresAt, closed), lte(invites.usedAt, closed))).run()
    tx.delete(friendLinks).where(or(lte(friendLinks.expiresAt, closed), lte(friendLinks.usedAt, closed))).run()

    return { unused: [...ideaPictures, ...unusedImages(tx, [...pictures, ...remembered])] }
  }, { behavior: 'immediate' })
}

export function picturesInUse(db: Db): Set<string> {
  const files = [
    ...db.select({ file: users.imageFile }).from(users).where(isNotNull(users.imageFile)).all(),
    ...db.select({ file: wishes.imageFile }).from(wishes).where(isNotNull(wishes.imageFile)).all(),
    ...db.select({ file: ideas.imageFile }).from(ideas).where(isNotNull(ideas.imageFile)).all(),
  ].map(row => row.file!)
  const remembered = db.select({ before: linkChanges.before }).from(linkChanges).where(eq(linkChanges.field, 'imageFile')).all()
    .flatMap(row => (JSON.parse(row.before) as string | null) ?? [])
  return new Set([...files, ...remembered])
}

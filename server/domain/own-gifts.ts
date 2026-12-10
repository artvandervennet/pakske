import { and, desc, eq, sql } from 'drizzle-orm'
import type { OwnGift } from '../../shared/schemas/list'
import type { Db } from '../db/client'
import { ownGifts } from '../db/schema'
import { DomainError } from './errors'

export const OWN_GIFTS_MAX = 200

const shape = { id: ownGifts.id, title: ownGifts.title, forName: ownGifts.forName, inHand: ownGifts.inHand }

/**
 * What someone gives that is on no list, written down for themselves. Every function here
 * reads and writes the rows of the person asking and nobody else's: the name a gift is for is
 * words, never looked up, so the person it is for can't find it from their own account.
 */
export function listOwnGifts(db: Db, userId: number): OwnGift[] {
  return db.select(shape).from(ownGifts).where(eq(ownGifts.userId, userId))
    .orderBy(desc(ownGifts.createdAt), desc(ownGifts.id)).all()
}

export function addOwnGift(db: Db, userId: number, input: { title: string, forName: string, inHand: boolean }): OwnGift {
  return db.transaction((tx) => {
    const { count } = tx.select({ count: sql<number>`count(*)` }).from(ownGifts).where(eq(ownGifts.userId, userId)).get()!
    if (count >= OWN_GIFTS_MAX) throw new DomainError('gift_limit')
    return tx.insert(ownGifts).values({ userId, ...input }).returning(shape).get()
  }, { behavior: 'immediate' })
}

export function setOwnGiftInHand(db: Db, userId: number, id: number, inHand: boolean): void {
  const marked = db.update(ownGifts).set({ inHand })
    .where(and(eq(ownGifts.id, id), eq(ownGifts.userId, userId)))
    .returning({ id: ownGifts.id }).get()
  if (!marked) throw new DomainError('not_found')
}

export function deleteOwnGift(db: Db, userId: number, id: number): void {
  const deleted = db.delete(ownGifts).where(and(eq(ownGifts.id, id), eq(ownGifts.userId, userId)))
    .returning({ id: ownGifts.id }).get()
  if (!deleted) throw new DomainError('not_found')
}

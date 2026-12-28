import { and, eq, gte, isNotNull, isNull, lt, ne, or } from 'drizzle-orm'
import { dayOf, monthBefore } from '../../shared/utils/day'
import type { Db } from '../db/client'
import { notices, received } from '../db/schema'

// A month before the last day to use something they got, someone is told once. It is their own
// gift and their own day: nobody else is in the notice.

/** The day is a month away or less. A day written down that late needs no reminder of what was just typed. */
export function remindedAlready(useBy: string | null, now: Date): string | null {
  return useBy !== null && monthBefore(useBy) <= dayOf(now) ? useBy : null
}

export function dropReminder(db: Db, receivedId: string): void {
  db.delete(notices).where(and(eq(notices.kind, 'gift_expires'), eq(notices.receivedId, receivedId))).run()
}

export function remindOfGifts(db: Db, now = new Date()): number {
  const today = dayOf(now)
  return db.transaction((tx) => {
    const late = tx.select({ id: received.id }).from(notices)
      .innerJoin(received, eq(received.id, notices.receivedId))
      .where(and(eq(notices.kind, 'gift_expires'), lt(received.useBy, today))).all()
    for (const { id } of late) dropReminder(tx, id)

    const due = tx.select().from(received)
      .where(and(isNotNull(received.useBy), isNull(received.usedAt), gte(received.useBy, today), or(isNull(received.remindedFor), ne(received.remindedFor, received.useBy))))
      .all()
      .filter(gift => monthBefore(gift.useBy!) <= today)
    for (const gift of due) {
      tx.insert(notices).values({ userId: gift.userId, kind: 'gift_expires', actorId: gift.userId, title: gift.title, receivedId: gift.id, createdAt: now }).run()
      tx.update(received).set({ remindedFor: gift.useBy }).where(eq(received.id, gift.id)).run()
    }
    return due.length
  }, { behavior: 'immediate' })
}

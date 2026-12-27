import { eq } from 'drizzle-orm'
import type { Db } from '../db/client'
import { listVisits } from '../db/schema'
import { shownListIds } from './friends'
import { groupListIds } from './santa'

/**
 * The lists someone has on their page, with when they last opened each: the ones they opened,
 * and at 0 the ones a friend shows them or a Secret Santa group has. A list that got a new
 * link is none of these until they open it again, so what the home page links to is never an
 * address they weren't given.
 */
export function listsOnPageOf(db: Db, userId: number): Map<number, number> {
  const openedAt = new Map(db.select({ listId: listVisits.listId, openedAt: listVisits.openedAt }).from(listVisits)
    .where(eq(listVisits.userId, userId)).all().map(row => [row.listId, row.openedAt.getTime()]))
  for (const listId of [...shownListIds(db, userId), ...groupListIds(db, userId)]) if (!openedAt.has(listId)) openedAt.set(listId, 0)
  return openedAt
}

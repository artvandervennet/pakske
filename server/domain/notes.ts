import { and, count, eq, ne } from 'drizzle-orm'
import { keptForBuyers, leftListAt } from '../../shared/utils/kept-for-buyers'
import type { Db } from '../db/client'
import { listOwners, notes, purchases, wishOwners } from '../db/schema'
import { DomainError } from './errors'
import { wishOnList } from './placement'

const MAX_NOTES_PER_WISH = 200

export function addNote(db: Db, token: string, wishId: number, userId: number, body: string): { id: string } {
  return db.transaction((tx) => {
    const { list, wish, placement } = wishOnList(tx, token, wishId)
    const owner = tx.select().from(wishOwners)
      .where(and(eq(wishOwners.wishId, wishId), eq(wishOwners.userId, userId))).get()
    // The list's owners too: one who took the wish off no longer owns it, but must not learn
    // anything about its notes through the list it left.
    const listOwner = tx.select().from(listOwners)
      .where(and(eq(listOwners.listId, list.id), eq(listOwners.userId, userId))).get()
    if (owner || listOwner) throw new DomainError('forbidden')
    const leftAt = leftListAt(placement.removedAt, wish.deletedAt, list.deletedAt)
    if (leftAt) {
      const bought = tx.select({ id: purchases.id }).from(purchases)
        .where(and(eq(purchases.wishId, wishId), eq(purchases.userId, userId))).get()
      if (!bought || !keptForBuyers(leftAt, placement.clearedAt, new Date())) throw new DomainError('not_found')
    }
    // Only after the owner is turned away: counting first would tell an owner that notes exist.
    const { total } = tx.select({ total: count() }).from(notes).where(eq(notes.wishId, wishId)).get()!
    if (total >= MAX_NOTES_PER_WISH) throw new DomainError('note_limit')
    return tx.insert(notes).values({ wishId, userId, body }).returning({ id: notes.id }).get()
  }, { behavior: 'immediate' })
}

export function deleteNote(db: Db, noteId: string, userId: number): void {
  const row = db.delete(notes).where(and(eq(notes.id, noteId), eq(notes.userId, userId))).returning({ id: notes.id }).get()
  if (!row) throw new DomainError('not_found')
}

export function editNote(db: Db, noteId: string, userId: number, body: string): void {
  db.transaction((tx) => {
    const own = and(eq(notes.id, noteId), eq(notes.userId, userId))
    if (!tx.select({ id: notes.id }).from(notes).where(own).get()) throw new DomainError('not_found')
    tx.update(notes).set({ body, editedAt: new Date() }).where(and(own, ne(notes.body, body))).run()
  }, { behavior: 'immediate' })
}

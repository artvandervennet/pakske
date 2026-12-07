import { and, asc, count, eq, max } from 'drizzle-orm'
import type { SectionDeleteInput, SectionInput, SectionPatchInput } from '../../shared/schemas/input'
import type { ListSection } from '../../shared/schemas/list'
import { MAX_SECTIONS } from '../../shared/utils/list-layout'
import type { Db } from '../db/client'
import { listSections, lists, listWishes, wishes } from '../db/schema'
import { DomainError } from './errors'
import { ownedListId } from './lists'
import { bottomOf, onListNow, takeOffList } from './placement'

// The groups of wishes on a list ("Games"), which the pages call groups: in the code a group is a
// Secret Santa's. Only the list's owners manage them, and everyone who opens the list gets the
// same ones. Nothing here reads what buyers did, so the groups depend on the owners alone.

export { MAX_SECTIONS }

const fields = { id: listSections.id, title: listSections.title, folded: listSections.folded }

/** The list's groups, in the owners' order. */
export function sectionsOf(db: Db, listId: number): ListSection[] {
  return db.select(fields).from(listSections)
    .where(eq(listSections.listId, listId))
    .orderBy(asc(listSections.position), asc(listSections.id))
    .all()
}

/** A new group on a list of the person's own, below the others, open and without wishes. */
export function addSection(db: Db, userId: number, token: string, input: SectionInput): ListSection {
  return db.transaction((tx) => {
    const listId = ownedListId(tx, userId, token)
    const { n, highest } = tx.select({ n: count(), highest: max(listSections.position) }).from(listSections)
      .where(eq(listSections.listId, listId)).get()!
    if (n >= MAX_SECTIONS) throw new DomainError('section_limit')
    return tx.insert(listSections)
      .values({ listId, title: input.title, position: highest === null ? 0 : highest + 1 })
      .returning(fields).get()
  }, { behavior: 'immediate' })
}

/** The group, if it is one of this list's; otherwise "not found". */
function sectionOnList(db: Db, listId: number, sectionId: number) {
  const section = db.select(fields).from(listSections)
    .where(and(eq(listSections.id, sectionId), eq(listSections.listId, listId))).get()
  if (!section) throw new DomainError('not_found')
  return section
}

/** Renames the group, or folds or opens it for everyone, or both: only what is given changes. */
export function updateSection(db: Db, userId: number, token: string, sectionId: number, change: SectionPatchInput): ListSection {
  const given = Object.fromEntries(Object.entries(change).filter(([, value]) => value !== undefined)) as SectionPatchInput
  return db.transaction((tx) => {
    const section = sectionOnList(tx, ownedListId(tx, userId, token), sectionId)
    if (Object.keys(given).length === 0) return section
    return tx.update(listSections).set(given).where(eq(listSections.id, sectionId)).returning(fields).get()
  }, { behavior: 'immediate' })
}

/**
 * Deletes the group and keeps its wishes: those on the list now go after every wish the list has
 * had, so they end up last among the wishes without a group, in the order they had. A wish taken
 * off the list loses the group too, so whoever still sees it finds it without one.
 *
 * With `withWishes` the wishes on the list now are taken off it instead, each the way a delete
 * from edit mode takes a wish off (`takeOffList`, as `deleteWishes` does): off this list only, a
 * wish no other list shows is deleted, and whoever bought it keeps seeing it for a while unless
 * `clearForBuyers`. Nothing here asks what anyone bought, so the answer is the same either way.
 */
export function deleteSection(db: Db, userId: number, token: string, sectionId: number, options: SectionDeleteInput = {}): void {
  db.transaction((tx) => {
    const listId = ownedListId(tx, userId, token)
    sectionOnList(tx, listId, sectionId)
    const inIt = tx.select({ wishId: listWishes.wishId }).from(listWishes)
      .innerJoin(wishes, eq(wishes.id, listWishes.wishId))
      .innerJoin(lists, eq(lists.id, listWishes.listId))
      .where(and(eq(listWishes.listId, listId), eq(listWishes.sectionId, sectionId), onListNow))
      .orderBy(asc(listWishes.position), asc(wishes.createdAt), asc(wishes.id))
      .all()
    if (options.withWishes) {
      for (const { wishId } of inIt) takeOffList(tx, listId, wishId, options.clearForBuyers)
    }
    else {
      const bottom = bottomOf(tx, listId)
      inIt.forEach(({ wishId }, i) => {
        tx.update(listWishes).set({ position: bottom + i })
          .where(and(eq(listWishes.listId, listId), eq(listWishes.wishId, wishId))).run()
      })
    }
    // Every placement in it, the taken-off ones too. The column's "set null" would do the same; the
    // rule says it here so it doesn't hang on how the database was migrated.
    tx.update(listWishes).set({ sectionId: null }).where(eq(listWishes.sectionId, sectionId)).run()
    tx.delete(listSections).where(eq(listSections.id, sectionId)).run()
  }, { behavior: 'immediate' })
}

/**
 * Numbers the list's groups in this order: the ones given first, then the others in the order
 * they had. An id that isn't one of this list's groups is ignored. Runs in the caller's
 * transaction.
 */
export function orderSections(db: Db, listId: number, sectionIds: number[]): void {
  const current = sectionsOf(db, listId).map(section => section.id)
  const given = sectionIds.filter(id => current.includes(id))
  const order = [...given, ...current.filter(id => !given.includes(id))]
  order.forEach((id, position) => {
    db.update(listSections).set({ position }).where(eq(listSections.id, id)).run()
  })
}

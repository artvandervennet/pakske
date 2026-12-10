import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm'
import type { ListLink, OwnGift, ToFind, ToFindPerson } from '../../shared/schemas/list'
import { plain } from '../../shared/utils/giving'
import type { Db } from '../db/client'
import { listOwners, lists, listVisits, toFindNames, toFindSkips, users } from '../db/schema'
import { DomainError } from './errors'
import { shownListIds } from './friends'
import { groupListIds, listDrawn } from './santa'

export const TO_FIND_NAMES_MAX = 100

interface Candidate {
  id: number
  name: string
  lists: ListLink[]
}

/**
 * Whom someone may still look for a present for: the owners of the lists on their page, and
 * whom they drew in a Secret Santa, with the list that person put in the group. A group's
 * other members are left out, though the page has their lists too: being in a group with
 * someone is no plan to give them something. Nothing here says that someone was drawn, or in
 * which group, and the page doesn't either: the group's own page shows the name only when asked to.
 *
 * Every function here reads and writes for the person asking alone. Whom they give to already
 * is handed in by the caller, so this file reads nothing of what anyone ticked or wrote on a list.
 */
function candidates(db: Db, userId: number): Map<number, Candidate> {
  const found = new Map<number, Candidate>()
  const person = (id: number, name: string) => {
    if (!found.has(id)) found.set(id, { id, name, lists: [] })
    return found.get(id)!
  }
  const add = (to: Candidate, list: ListLink) => {
    if (!to.lists.some(one => one.token === list.token)) to.lists.push({ token: list.token, title: list.title })
  }
  const own = new Set(db.select({ listId: listOwners.listId }).from(listOwners)
    .where(eq(listOwners.userId, userId)).all().map(row => row.listId))
  for (const drawn of listDrawn(db, userId)) {
    const one = person(drawn.id, drawn.name)
    if (drawn.list && !own.has(drawn.list.id)) add(one, drawn.list)
  }

  const viaGroup = groupListIds(db, userId)
  const opened = db.select({ listId: listVisits.listId }).from(listVisits)
    .where(eq(listVisits.userId, userId))
    .orderBy(desc(listVisits.openedAt), desc(listVisits.listId))
    .all()
    .map(row => row.listId)
    .filter(listId => !viaGroup.has(listId))
  const onPage = [...new Set([...shownListIds(db, userId), ...opened])]
  if (onPage.length === 0) return found

  const owners = db.select({ listId: lists.id, token: lists.token, title: lists.title, id: users.id, name: users.displayName })
    .from(listOwners)
    .innerJoin(lists, eq(lists.id, listOwners.listId))
    .innerJoin(users, eq(users.id, listOwners.userId))
    .where(and(inArray(listOwners.listId, onPage), isNull(lists.deletedAt)))
    .orderBy(asc(listOwners.addedAt), asc(listOwners.userId))
    .all()
    .filter(row => !own.has(row.listId))
    .sort((a, b) => onPage.indexOf(a.listId) - onPage.indexOf(b.listId))
  for (const owner of owners) add(person(owner.id, owner.name), owner)
  return found
}

/**
 * Who is left: nothing ticked for them, nothing written down for them, and not taken off.
 * A tick counts for the accounts it is for; a gift someone wrote down counts for its name,
 * whatever the capitals and accents, as it does where the home page puts it. A name someone
 * added themselves is left out while a person with that name is listed, so it shows once.
 * Who was taken off is named only while they would be listed otherwise, to be put back by name.
 */
export function listToFind(db: Db, userId: number, given: { ids: number[], names: string[] }[], gifts: OwnGift[]): ToFind {
  const tickedFor = new Set(given.flatMap(group => group.ids))
  const tickedForName = new Set(given.flatMap(group => group.names).map(plain))
  const giftFor = new Set(gifts.map(gift => plain(gift.forName)))
  const takenOff = new Set(db.select({ personId: toFindSkips.personId }).from(toFindSkips)
    .where(eq(toFindSkips.userId, userId)).all().map(row => row.personId))

  const left = [...candidates(db, userId).values()].filter(person => !tickedFor.has(person.id) && !giftFor.has(plain(person.name)))
  const listed = left.filter(person => !takenOff.has(person.id))
  const listedNames = new Set(listed.map(person => plain(person.name)))
  const added = db.select({ id: toFindNames.id, name: toFindNames.name }).from(toFindNames)
    .where(eq(toFindNames.userId, userId))
    .orderBy(asc(toFindNames.id))
    .all()
    .filter(({ name }) => !giftFor.has(plain(name)) && !tickedForName.has(plain(name)) && !listedNames.has(plain(name)))

  const people: ToFindPerson[] = [
    ...listed.map(person => ({ kind: 'person' as const, ...person })),
    ...added.map(name => ({ kind: 'name' as const, ...name })),
  ]
  const byName = (a: { id: number, name: string }, b: { id: number, name: string }) => plain(a.name).localeCompare(plain(b.name)) || a.id - b.id
  people.sort(byName)
  const skipped = left.filter(person => takenOff.has(person.id)).map(({ id, name }) => ({ id, name })).sort(byName)
  return { people, skipped }
}

/** A name they have already, whatever the capitals and accents, is given back as it is. */
export function addToFindName(db: Db, userId: number, name: string): { id: number, name: string } {
  return db.transaction((tx) => {
    const mine = tx.select({ id: toFindNames.id, name: toFindNames.name }).from(toFindNames).where(eq(toFindNames.userId, userId)).all()
    const same = mine.find(row => plain(row.name) === plain(name))
    if (same) return same
    if (mine.length >= TO_FIND_NAMES_MAX) throw new DomainError('person_limit')
    return tx.insert(toFindNames).values({ userId, name }).returning({ id: toFindNames.id, name: toFindNames.name }).get()
  }, { behavior: 'immediate' })
}

export function deleteToFindName(db: Db, userId: number, id: number): void {
  const deleted = db.delete(toFindNames).where(and(eq(toFindNames.id, id), eq(toFindNames.userId, userId)))
    .returning({ id: toFindNames.id }).get()
  if (!deleted) throw new DomainError('not_found')
}

/**
 * Only someone who has a list on their page, or whom they drew, can be taken off. Anyone else
 * is "not found", whether that account exists or not, so this stores nothing about an account
 * they have nothing to do with and says nothing about which ids exist.
 */
export function takeOffToFind(db: Db, userId: number, personId: number): void {
  if (!candidates(db, userId).has(personId)) throw new DomainError('not_found')
  db.insert(toFindSkips).values({ userId, personId }).onConflictDoNothing().run()
}

/** Putting back someone who isn't off is fine: the answer is the same, whoever that is. */
export function putBackToFind(db: Db, userId: number, personId: number): void {
  db.delete(toFindSkips).where(and(eq(toFindSkips.userId, userId), eq(toFindSkips.personId, personId))).run()
}

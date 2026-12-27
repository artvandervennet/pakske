import { and, asc, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm'
import type { IdeaInput, IdeaPatchInput } from '../../shared/schemas/input'
import type { GivenIdea, Idea } from '../../shared/schemas/list'
import { keptForBuyers } from '../../shared/utils/kept-for-buyers'
import type { Price } from '../../shared/utils/price'
import { hostOf } from '../../shared/utils/wish-line'
import type { Db } from '../db/client'
import { ideas, listOwners, lists, users } from '../db/schema'
import { DomainError } from './errors'
import { listsOnPageOf } from './lists-on-page'
import type { GivenTo } from './purchases'
import { editOf, hasOwnPhoto, linksOf } from './wish-fields'

export const IDEAS_MAX = 100

type IdeaRow = typeof ideas.$inferSelect

/**
 * What someone thinks of giving, written on someone else's list. Every function here reads and
 * writes the rows of the person asking and nobody else's, so an idea is as absent for the
 * list's owners as for the others who open it: someone else's answers "not found", like one
 * that doesn't exist. Nothing here reads what was bought or written about a wish.
 *
 * A photo under /uploads opens for whoever has its address. The photo of an idea has an
 * address of its own that asks who is there, and the name of its file is never sent. The start
 * of that name is on the address, so it changes when the photo does.
 */
export function ideaImageUrl(row: Pick<IdeaRow, 'id' | 'imageFile'>, token: string): string | null {
  return row.imageFile ? `/api/lists/${token}/ideas/${row.id}/image?v=${row.imageFile.slice(0, 8)}` : null
}

function toIdea(row: IdeaRow, token: string): Idea {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    urls: linksOf(row),
    image: ideaImageUrl(row, token),
    imageFromLink: row.imageFromLink,
    quantity: row.quantity,
    price: row.priceCents !== null && row.priceCurrency !== null
      ? { cents: row.priceCents, currency: row.priceCurrency, fromLink: row.priceFromLink }
      : null,
    giving: row.giving,
  }
}

/** The list, for someone who can have ideas on it: it is live, and not theirs. */
function othersListId(db: Db, userId: number, token: string): number {
  const list = db.select({ id: lists.id }).from(lists).where(and(eq(lists.token, token), isNull(lists.deletedAt))).get()
  if (!list) throw new DomainError('not_found')
  const owns = db.select({ userId: listOwners.userId }).from(listOwners)
    .where(and(eq(listOwners.listId, list.id), eq(listOwners.userId, userId))).get()
  if (owns) throw new DomainError('forbidden')
  return list.id
}

function myIdea(db: Db, userId: number, token: string, id: number): IdeaRow {
  const row = db.select().from(ideas)
    .where(and(eq(ideas.id, id), eq(ideas.userId, userId), eq(ideas.listId, othersListId(db, userId, token)))).get()
  if (!row) throw new DomainError('not_found')
  return row
}

function change(db: Db, row: IdeaRow, token: string, set: Partial<IdeaRow>): Idea {
  return toIdea(db.update(ideas).set({ ...set, updatedAt: new Date() }).where(eq(ideas.id, row.id)).returning().get(), token)
}

const files = (...names: (string | null)[]): string[] => names.filter(name => name !== null)

export function listIdeas(db: Db, userId: number, token: string): Idea[] {
  return db.select().from(ideas)
    .where(and(eq(ideas.userId, userId), eq(ideas.listId, othersListId(db, userId, token))))
    .orderBy(asc(ideas.createdAt), asc(ideas.id)).all()
    .map(row => toIdea(row, token))
}

export function addIdea(db: Db, userId: number, token: string, { titleFromLink: _named, ...input }: IdeaInput): Idea {
  return db.transaction((tx) => {
    const listId = othersListId(tx, userId, token)
    const { count } = tx.select({ count: sql<number>`count(*)` }).from(ideas)
      .where(and(eq(ideas.userId, userId), eq(ideas.listId, listId))).get()!
    if (count >= IDEAS_MAX) throw new DomainError('idea_limit')
    return toIdea(tx.insert(ideas).values({ userId, listId, ...input }).returning().get(), token)
  }, { behavior: 'immediate' })
}

export function updateIdea(db: Db, userId: number, token: string, id: number, input: IdeaPatchInput): { idea: Idea, unused: string[], coverOf: string | null, priceOf: string | null } {
  return db.transaction((tx) => {
    const current = myIdea(tx, userId, token, id)
    const { set, dropCover, coverOf, priceOf } = editOf(current, input)
    // More of it leaves something to buy, so the mark that it is bought goes, as on a wish.
    const more = input.quantity !== undefined && input.quantity > current.quantity
    const idea = change(tx, current, token, { ...set, ...(more ? { inHand: false } : {}) })
    return { idea, unused: dropCover ? files(current.imageFile) : [], coverOf, priceOf }
  }, { behavior: 'immediate' })
}

export function deleteIdea(db: Db, userId: number, token: string, id: number): { unused: string[] } {
  return db.transaction((tx) => {
    const current = myIdea(tx, userId, token, id)
    tx.delete(ideas).where(eq(ideas.id, current.id)).run()
    return { unused: files(current.imageFile) }
  }, { behavior: 'immediate' })
}

/** What they don't give, they haven't bought: the mark goes with the tick. */
export function setIdeaGiving(db: Db, userId: number, token: string, id: number, giving: boolean): void {
  db.transaction((tx) => {
    const current = myIdea(tx, userId, token, id)
    tx.update(ideas).set({ giving, inHand: giving && current.inHand }).where(eq(ideas.id, current.id)).run()
  }, { behavior: 'immediate' })
}

export function setIdeaInHand(db: Db, userId: number, id: number, inHand: boolean): void {
  const marked = db.update(ideas).set({ inHand })
    .where(and(eq(ideas.id, id), eq(ideas.userId, userId), eq(ideas.giving, true)))
    .returning({ id: ideas.id }).get()
  if (!marked) throw new DomainError('not_found')
}

export function setIdeaImage(db: Db, userId: number, token: string, id: number, imageFile: string | null): { idea: Idea, unused: string[], coverOf: string | null } {
  return db.transaction((tx) => {
    const current = myIdea(tx, userId, token, id)
    return {
      idea: change(tx, current, token, { imageFile, imageFromLink: false }),
      unused: files(current.imageFile),
      coverOf: imageFile === null && hasOwnPhoto(current) ? linksOf(current)[0] ?? null : null,
    }
  }, { behavior: 'immediate' })
}

export function setIdeaCover(db: Db, userId: number, token: string, id: number, address: string, imageFile: string): { idea: Idea | null, unused: string[] } {
  return db.transaction((tx) => {
    const current = myIdea(tx, userId, token, id)
    if (linksOf(current)[0] !== address || hasOwnPhoto(current)) return { idea: null, unused: [imageFile] }
    return { idea: change(tx, current, token, { imageFile, imageFromLink: true }), unused: files(current.imageFile) }
  }, { behavior: 'immediate' })
}

export function setIdeaTitle(db: Db, userId: number, token: string, id: number, address: string, title: string): Idea | null {
  return db.transaction((tx) => {
    const current = myIdea(tx, userId, token, id)
    if (linksOf(current)[0] !== address || current.title !== hostOf(address)) return null
    return change(tx, current, token, { title })
  }, { behavior: 'immediate' })
}

export function setIdeaPrice(db: Db, userId: number, token: string, id: number, address: string, price: Price): Idea | null {
  return db.transaction((tx) => {
    const current = myIdea(tx, userId, token, id)
    if (linksOf(current)[0] !== address || current.priceCents !== null) return null
    return change(tx, current, token, { priceCents: price.cents, priceCurrency: price.currency, priceFromLink: true })
  }, { behavior: 'immediate' })
}

/** Also on a list that was deleted: the home page shows a ticked idea for as long as it is kept. */
export function ideaPicture(db: Db, userId: number, token: string, id: number): string {
  const row = db.select({ file: ideas.imageFile }).from(ideas).innerJoin(lists, eq(lists.id, ideas.listId))
    .where(and(eq(ideas.id, id), eq(ideas.userId, userId), eq(lists.token, token))).get()
  if (!row?.file) throw new DomainError('not_found')
  return row.file
}

export function isIdeaPicture(db: Db, file: string): boolean {
  return db.select({ id: ideas.id }).from(ideas).where(eq(ideas.imageFile, file)).get() !== undefined
}

export function ideaPicturesOf(db: Db, userId: number): string[] {
  return files(...db.select({ file: ideas.imageFile }).from(ideas)
    .where(and(eq(ideas.userId, userId), isNotNull(ideas.imageFile))).all().map(row => row.file))
}

/**
 * Puts the ideas someone ticked beside the wishes they ticked, under the accounts that own the
 * list. Like those wishes they are left out while the list isn't on the person's page, or is
 * their own by now.
 */
export function withIdeas(db: Db, userId: number, given: GivenTo[], now = new Date()): (GivenTo & { ideas: GivenIdea[] })[] {
  const groups = given.map(group => ({ ...group, ideas: [] as GivenIdea[] }))
  const ticked = db.select({ idea: ideas, list: lists }).from(ideas)
    .innerJoin(lists, eq(lists.id, ideas.listId))
    .where(and(eq(ideas.userId, userId), eq(ideas.giving, true)))
    .orderBy(desc(ideas.createdAt), desc(ideas.id)).all()
  if (!ticked.length) return groups

  const onPage = listsOnPageOf(db, userId)
  const keyOf = (ids: number[]) => [...ids].sort((a, b) => a - b).join(' ')
  const byKey = new Map(groups.map(group => [keyOf(group.ids), group]))
  for (const { idea, list } of ticked) {
    if (!onPage.has(list.id) || (list.deletedAt && !keptForBuyers(list.deletedAt, null, now))) continue
    const owners = db.select({ id: users.id, name: users.displayName }).from(listOwners)
      .innerJoin(users, eq(users.id, listOwners.userId))
      .where(eq(listOwners.listId, list.id))
      .orderBy(asc(listOwners.addedAt), asc(listOwners.userId)).all()
    if (owners.some(owner => owner.id === userId)) continue
    const key = keyOf(owners.map(owner => owner.id))
    let group = byKey.get(key)
    if (!group) {
      group = { ids: owners.map(owner => owner.id), names: owners.map(owner => owner.name), wishes: [], ideas: [] }
      byKey.set(key, group)
      groups.push(group)
    }
    group.ideas.push({
      id: idea.id,
      title: idea.title,
      image: ideaImageUrl(idea, list.token),
      quantity: idea.quantity,
      inHand: idea.inHand,
      token: list.token,
      listTitle: list.title,
      listDeleted: list.deletedAt !== null,
    })
  }
  return groups
}

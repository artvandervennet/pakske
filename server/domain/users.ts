import { and, count, eq } from 'drizzle-orm'
import type { Db } from '../db/client'
import { linkChanges, notices, users, wishLinks } from '../db/schema'
import { DomainError } from './errors'
import { ideaPicturesOf } from './ideas'
import { insertList, listsOwnedAlone, removeList } from './lists'
import { leaveEveryGroup } from './santa'
import { dismissNotice, unusedImages } from './undo'

export interface NewUser {
  email: string
  displayName: string
  passwordHash: string | null
  firebaseUid?: string | null
  googleSub?: string | null
  emailConfirmedAt?: Date | null
  holidayMail?: 'off' | 'on'
}

export type AccountLocale = 'nl' | 'en'

export function localeOfPath(path: string): AccountLocale {
  return /^\/en(?:[/?#]|$)/.test(path) ? 'en' : 'nl'
}

const FIRST_LIST_TITLE: Record<AccountLocale, string> = { nl: 'Verlanglijst', en: 'Wishlist' }

export function createUser(db: Db, input: NewUser, options: { maxUsers?: number, locale?: AccountLocale } = {}) {
  return db.transaction((tx) => {
    if (options.maxUsers !== undefined) {
      const { total } = tx.select({ total: count() }).from(users).get()!
      if (total >= options.maxUsers) throw new DomainError('registration_closed')
    }
    if (tx.select({ id: users.id }).from(users).where(eq(users.email, input.email)).get()) throw new DomainError('email_taken')
    const user = tx.insert(users).values({ ...input, locale: options.locale }).returning().get()
    insertList(tx, user.id, FIRST_LIST_TITLE[options.locale ?? 'nl'])
    return user
  }, { behavior: 'immediate' })
}

export function findUserByEmail(db: Db, email: string) {
  return db.select().from(users).where(eq(users.email, email)).get()
}

export function findUserById(db: Db, id: number) {
  return db.select().from(users).where(eq(users.id, id)).get()
}

/** After a restore the same id can belong to someone else; the moment the account was made tells them apart. */
export function sessionBelongsTo(
  session: { id: number, createdAt?: number },
  account: { id: number, createdAt: Date } | undefined,
): boolean {
  return account !== undefined
    && account.id === session.id
    && account.createdAt.getTime() === session.createdAt
}

export function updateDisplayName(db: Db, userId: number, displayName: string): void {
  updateProfile(db, userId, { displayName })
}

export function updateProfile(db: Db, userId: number, change: { displayName?: string, anonymousDefault?: boolean, currency?: string, holidayMail?: boolean, noticeMail?: boolean, locale?: AccountLocale }) {
  const { holidayMail, ...rest } = change
  const given = Object.fromEntries(Object.entries({ ...rest, holidayMail: holidayMail === undefined ? undefined : holidayMail ? 'on' : 'off' }).filter(([, value]) => value !== undefined))
  const user = db.update(users).set(given).where(eq(users.id, userId)).returning().get()
  if (!user) throw new DomainError('not_found')
  return user
}

export function setLocale(db: Db, userId: number, locale: AccountLocale): void {
  db.update(users).set({ locale }).where(eq(users.id, userId)).run()
}

export function setPasswordHash(db: Db, userId: number, passwordHash: string) {
  db.update(users).set({ passwordHash }).where(eq(users.id, userId)).run()
}

export function setPicture(db: Db, userId: number, imageFile: string | null): { unused: string[] } {
  return db.transaction((tx) => {
    const before = tx.select({ imageFile: users.imageFile }).from(users).where(eq(users.id, userId)).get()
    if (!before) throw new DomainError('not_found')
    tx.update(users).set({ imageFile }).where(eq(users.id, userId)).run()
    return { unused: before.imageFile && before.imageFile !== imageFile ? [before.imageFile] : [] }
  }, { behavior: 'immediate' })
}

export function deleteUser(db: Db, userId: number): { unused: string[] } {
  return db.transaction((tx) => {
    const unused: string[] = []
    const own = tx.select({ imageFile: users.imageFile }).from(users).where(eq(users.id, userId)).get()
    if (own?.imageFile) unused.push(own.imageFile)
    unused.push(...ideaPicturesOf(tx, userId))
    for (const notice of tx.select({ id: notices.id }).from(notices).where(eq(notices.userId, userId)).all()) {
      unused.push(...dismissNotice(tx, userId, notice.id).unused)
    }

    const kept = tx.select({ before: linkChanges.before }).from(linkChanges)
      .innerJoin(wishLinks, eq(wishLinks.id, linkChanges.linkId))
      .where(and(eq(wishLinks.userId, userId), eq(linkChanges.field, 'imageFile')))
      .all()
      .map(row => JSON.parse(row.before) as string | null)
    leaveEveryGroup(tx, userId)
    for (const listId of listsOwnedAlone(tx, userId)) removeList(tx, listId)
    tx.delete(users).where(eq(users.id, userId)).run()
    return { unused: [...unused, ...unusedImages(tx, kept)] }
  }, { behavior: 'immediate' })
}

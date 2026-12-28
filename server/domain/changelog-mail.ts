import { and, asc, eq, isNotNull, isNull, ne, or } from 'drizzle-orm'
import { releasesAfter, type Release } from '../../shared/utils/changelog'
import { dayOf, hourOf } from '../../shared/utils/day'
import type { Db } from '../db/client'
import { users } from '../db/schema'

/** Between these hours in Brussels, so a server that was down doesn't mail at night. */
const HOURS = { from: 17, to: 21 }

export interface ChangelogRecipient { id: number, email: string, displayName: string, locale: 'nl' | 'en', createdAt: Date }

export interface ChangelogNews { user: ChangelogRecipient, releases: Release[] }

/** From the version that is out now: what came before it is on the page. */
export function followChangelog(db: Db, userId: number, releases: Release[]): void {
  db.update(users).set({ changelogMailedTo: releases[0]?.version ?? '0.0.0' })
    .where(and(eq(users.id, userId), isNull(users.changelogMailedTo))).run()
}

export function unfollowChangelog(db: Db, userId: number): void {
  db.update(users).set({ changelogMailedTo: null }).where(eq(users.id, userId)).run()
}

/** One mail on a day, with every version since the last one. */
export function dueChangelogMails(db: Db, releases: Release[], now = new Date()): ChangelogNews[] {
  const hour = hourOf(now)
  if (hour < HOURS.from || hour >= HOURS.to) return []
  return db.select({ id: users.id, email: users.email, displayName: users.displayName, locale: users.locale, createdAt: users.createdAt, mailedTo: users.changelogMailedTo }).from(users)
    .where(and(
      isNotNull(users.changelogMailedTo),
      isNotNull(users.emailConfirmedAt),
      or(isNull(users.changelogMailedOn), ne(users.changelogMailedOn, dayOf(now))),
    ))
    .orderBy(asc(users.id))
    .all()
    .flatMap(({ mailedTo, ...user }) => {
      const news = releasesAfter(releases, mailedTo!)
      return news.length ? [{ user, releases: news }] : []
    })
}

/** Someone who stopped while the mail was on its way stays stopped. */
export function changelogMailSent(db: Db, news: ChangelogNews, now = new Date()): void {
  db.update(users).set({ changelogMailedTo: news.releases[0]!.version, changelogMailedOn: dayOf(now) })
    .where(and(eq(users.id, news.user.id), isNotNull(users.changelogMailedTo))).run()
}

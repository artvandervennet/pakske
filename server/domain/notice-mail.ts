import { and, asc, eq, gt, inArray, isNotNull, isNull, ne, or } from 'drizzle-orm'
import type { NoticeView } from '../../shared/schemas/list'
import { dayOf, hourOf } from '../../shared/utils/day'
import type { Db } from '../db/client'
import { friendRequests, notices, users } from '../db/schema'
import { listRequests } from './friends'
import { listNotices } from './notices'

// The evening mail holds what is under the bell and nobody read yet. It is made from what the
// bell shows, so it says no more than that, and its links end when the bell's do.

/** Between these hours in Brussels: late enough to hold the day, and never at night. */
export const NOTICE_HOURS = { from: 20, to: 23 }

/** Older ones aren't new: someone who turns the mail on doesn't get all they ever left unread. */
const NEW_FOR_MS = 3 * 24 * 60 * 60 * 1000

export interface MailedRequest { id: string, from: string }

export interface NoticeNews {
  user: { id: number, email: string, displayName: string, locale: 'nl' | 'en', createdAt: Date }
  notices: NoticeView[]
  requests: MailedRequest[]
}

export function dueNoticeMails(db: Db, now = new Date()): NoticeNews[] {
  const hour = hourOf(now)
  if (hour < NOTICE_HOURS.from || hour >= NOTICE_HOURS.to) return []
  const since = new Date(now.getTime() - NEW_FOR_MS)
  const people = db.select({ id: users.id, email: users.email, displayName: users.displayName, locale: users.locale, createdAt: users.createdAt }).from(users)
    .where(and(
      eq(users.noticeMail, true),
      // These mails name other people, so they only go where the account's owner reads them.
      isNotNull(users.emailConfirmedAt),
      or(isNull(users.noticesMailedOn), ne(users.noticesMailedOn, dayOf(now))),
    ))
    .orderBy(asc(users.id))
    .all()
  return people.flatMap((user) => {
    const waiting = new Set([
      ...db.select({ id: notices.id }).from(notices)
        .where(and(eq(notices.userId, user.id), isNull(notices.seenAt), isNull(notices.mailedAt), gt(notices.createdAt, since))).all(),
      ...db.select({ id: friendRequests.id }).from(friendRequests)
        .where(and(eq(friendRequests.toUser, user.id), isNull(friendRequests.seenAt), isNull(friendRequests.mailedAt), gt(friendRequests.createdAt, since))).all(),
    ].map(row => row.id))
    if (!waiting.size) return []
    const news = {
      user,
      notices: listNotices(db, user.id).filter(notice => waiting.has(notice.id)),
      requests: listRequests(db, user.id).incoming.filter(request => waiting.has(request.id)).map(({ id, from }) => ({ id, from })),
    }
    return news.notices.length || news.requests.length ? [news] : []
  })
}

/** Only what was in the mail: what came in while it was on its way is for the next one. */
export function noticeMailSent(db: Db, news: NoticeNews, now = new Date()): void {
  db.transaction((tx) => {
    tx.update(users).set({ noticesMailedOn: dayOf(now) }).where(eq(users.id, news.user.id)).run()
    if (news.notices.length) tx.update(notices).set({ mailedAt: now }).where(inArray(notices.id, news.notices.map(notice => notice.id))).run()
    if (news.requests.length) tx.update(friendRequests).set({ mailedAt: now }).where(inArray(friendRequests.id, news.requests.map(request => request.id))).run()
  }, { behavior: 'immediate' })
}

import { and, asc, count, eq, isNotNull, isNull, lt, or } from 'drizzle-orm'
import { dayOf, hourOf } from '../../shared/utils/day'
import type { Db } from '../db/client'
import { users } from '../db/schema'

/** The first half of November: in time for Sinterklaas, and long enough to spread the mails. */
const WINDOW = { from: '11-01', to: '11-15' }
const HOURS = { from: 10, to: 20 }

/** Resend's free plan takes 100 mails a day. The rest is for the mails about new wishes. */
export const HOLIDAY_MAILS_A_DAY = 60

export type HolidayRecipient = { id: number, email: string, displayName: string, locale: 'nl' | 'en', createdAt: Date }

export function dueHolidayMails(db: Db, now = new Date()): HolidayRecipient[] {
  const today = dayOf(now)
  const [year, monthDay] = [today.slice(0, 4), today.slice(5)]
  const hour = hourOf(now)
  if (monthDay < WINDOW.from || monthDay > WINDOW.to || hour < HOURS.from || hour >= HOURS.to) return []
  const { sent } = db.select({ sent: count() }).from(users).where(eq(users.holidayMailedOn, today)).get()!
  return db.select({ id: users.id, email: users.email, displayName: users.displayName, locale: users.locale, createdAt: users.createdAt }).from(users)
    .where(and(
      or(eq(users.holidayMail, 'before'), and(eq(users.holidayMail, 'on'), isNotNull(users.emailConfirmedAt))),
      or(isNull(users.holidayMailedOn), lt(users.holidayMailedOn, `${year}-01-01`)),
      // Someone who joined this month needs no reminder that the site exists.
      lt(users.createdAt, new Date(`${year}-${WINDOW.from}T00:00:00+01:00`)),
    ))
    .orderBy(asc(users.id))
    .limit(Math.max(0, HOLIDAY_MAILS_A_DAY - sent))
    .all()
}

export function holidayMailSent(db: Db, userId: number, now = new Date()): void {
  db.update(users).set({ holidayMailedOn: dayOf(now) }).where(eq(users.id, userId)).run()
}

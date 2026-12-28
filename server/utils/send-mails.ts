import { createHash } from 'node:crypto'
import type { Release } from '../../shared/utils/changelog'
import { dayOf } from '../../shared/utils/day'
import type { Db } from '../db/client'
import { changelogMailSent, dueChangelogMails } from '../domain/changelog-mail'
import { dueHolidayMails, holidayMailSent } from '../domain/holiday-mail'
import { changelogMail, holidayMail, noticesMail, type MailLinks, type MailText } from '../domain/mails'
import { dueNoticeMails, noticeMailSent } from '../domain/notice-mail'
import { mailToken, type MailKind } from './mail-token'
import type { Mailer } from './mailer'

interface Recipient { id: number, email: string, locale: 'nl' | 'en', createdAt: Date }

/** Resend takes ten requests a second. */
const PAUSE_MS = 150

/**
 * Sends what is due now. What was sent is written down per person right after, so a restart
 * halfway goes on where it stopped. `refused` keeps this from trying a mail that Resend turned
 * down again every quarter of an hour; it lives as long as the server does.
 */
export async function sendDueMails(
  db: Db,
  mailer: Mailer,
  settings: { site: string, secret: string, releases: Release[], pause?: number },
  refused: Set<string>,
  now = new Date(),
): Promise<number> {
  let sent = 0
  const pause = () => new Promise(resolve => setTimeout(resolve, settings.pause ?? PAUSE_MS))

  /** False when there is no point in going on. */
  async function send(user: Recipient, kind: MailKind, write: (links: MailLinks) => MailText, done: () => void, once?: string): Promise<boolean> {
    const token = mailToken({ userId: user.id, createdAt: user.createdAt.getTime(), kind }, settings.secret)
    const text = write({ site: settings.site, unsubscribe: `${settings.site}${user.locale === 'en' ? '/en' : ''}/mail/${token}` })
    // A try whose answer got lost may have arrived. The evening mail goes by its day, or a newer
    // notice would bring the ones before it a second time. The others go by their words.
    const key = createHash('sha256').update(JSON.stringify([user.id, user.email, kind, once ?? text])).digest('hex')
    if (refused.has(key)) return true
    const result = await mailer({ ...text, to: user.email, unsubscribe: `${settings.site}/mail/${token}`, key })
    if (result === 'stop') return false
    if (result === 'refused') refused.add(key)
    else {
      done()
      sent++
    }
    await pause()
    return true
  }

  for (const news of dueNoticeMails(db, now)) {
    if (!await send(news.user, 'notices', links => noticesMail(news, links), () => noticeMailSent(db, news, now), dayOf(now))) return sent
  }
  for (const user of dueHolidayMails(db, now)) {
    if (!await send(user, 'holiday', links => holidayMail(user, links), () => holidayMailSent(db, user.id, now))) return sent
  }
  // Last: when the day's mails run out, these can best wait.
  for (const news of dueChangelogMails(db, settings.releases, now)) {
    if (!await send(news.user, 'changelog', links => changelogMail(news, links), () => changelogMailSent(db, news, now))) return sent
  }
  return sent
}

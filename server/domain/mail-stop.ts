import type { Db } from '../db/client'
import type { MailStop } from '../utils/mail-token'
import { unfollowChangelog } from './changelog-mail'
import { unfollowAll } from './follows'
import { findUserById, sessionBelongsTo, updateProfile } from './users'

/** Null for an account that is gone, or whose id now belongs to someone else. */
export function mailStopUser(db: Db, stop: MailStop) {
  const user = findUserById(db, stop.userId)
  return user && sessionBelongsTo({ id: stop.userId, createdAt: stop.createdAt }, user) ? user : null
}

export function stopMails(db: Db, stop: MailStop): boolean {
  const user = mailStopUser(db, stop)
  if (!user) return false
  if (stop.kind === 'updates') unfollowAll(db, user.id)
  else if (stop.kind === 'changelog') unfollowChangelog(db, user.id)
  else updateProfile(db, user.id, { holidayMail: false })
  return true
}

import type { H3Event } from 'h3'
import { confirmAddress } from '../domain/accounts'
import { followedLists } from '../domain/follows'
import { findUserById } from '../domain/users'

const HOUR = 60 * 60 * 1000

/** Where Firebase's own page leads on to: Settings asks Firebase whether the address is confirmed. */
function settingsPageUrl(event: H3Event, locale: 'nl' | 'en'): string {
  return `${siteOrigin(event)}${locale === 'en' ? '/en' : ''}/settings`
}

/**
 * Someone who followed the link on Firebase's own page and came back another way would wait for
 * mails that never come. So while they wait for one, an ordinary visit asks Firebase too, after
 * the answer went out and every ten minutes at most.
 */
export function noticeConfirmation(event: H3Event, userId: number): void {
  if (!mailSettings()) return
  const user = findUserById(useDb(), userId)
  if (!user || user.emailConfirmedAt !== null) return
  if (user.holidayMail !== 'on' && user.changelogMailedTo === null && !followedLists(useDb(), userId).length) return
  const key = `confirm-seen:${userId}`
  if (isLimited(key, 1)) return
  countHit(key, HOUR / 6)
  event.waitUntil(firebaseRefreshToken(event)
    .then(refreshToken => confirmAddress(useDb(), useIdentity(), userId, refreshToken, { ask: false }))
    .catch(error => console.error('[pakske] asking for a confirmation failed:', error instanceof Error ? error.name : 'unknown error')))
}

/**
 * Whether the address is confirmed; if not, Firebase mails a link for it, three times an hour at
 * most. What the person asked for is saved by then, so a Firebase that fails changes nothing.
 */
export async function askToConfirm(
  event: H3Event,
  user: { id: number, email: string, emailConfirmedAt: Date | null },
  locale: 'nl' | 'en',
  refreshToken?: string,
): Promise<boolean> {
  if (user.emailConfirmedAt !== null) return true
  const key = `confirm-mail:${user.id}`
  const ask = !isLimited(key, 3)
  try {
    const answer = await confirmAddress(useDb(), useIdentity(), user.id, refreshToken ?? await firebaseRefreshToken(event), { ask, locale, continueUrl: settingsPageUrl(event, locale) })
    if (answer === 'sent') countHit(key, HOUR)
    return answer === 'confirmed'
  }
  catch (error) {
    console.error('[pakske] confirmation mail failed:', error instanceof Error ? error.name : 'unknown error')
    return false
  }
}

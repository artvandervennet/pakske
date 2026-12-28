import type { H3Event } from 'h3'
import { confirmAddress } from '../domain/accounts'

const HOUR = 60 * 60 * 1000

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
    const answer = await confirmAddress(useDb(), useIdentity(), user.id, refreshToken ?? await firebaseRefreshToken(event), { ask, locale, continueUrl: loginPageUrl(event, locale) })
    if (answer === 'sent') countHit(key, HOUR)
    return answer === 'confirmed'
  }
  catch (error) {
    console.error('[pakske] confirmation mail failed:', error instanceof Error ? error.name : 'unknown error')
    return false
  }
}

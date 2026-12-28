import type { MailText } from '../domain/mails'

export interface Mail extends MailText {
  to: string
  /** The address a mail program posts to for its own unsubscribe button. */
  unsubscribe: string
  /** Two mails under one key within a day arrive once: the first of them. */
  key: string
}

/** 'refused' is about this one mail; 'stop' means the next one would fare no better. */
export type MailResult = 'sent' | 'refused' | 'stop'

export type Mailer = (mail: Mail) => Promise<MailResult>

export function resendMailer(settings: { key: string, from: string, replyTo?: string }, send: typeof fetch = fetch): Mailer {
  return async (mail) => {
    let response: Response
    try {
      response = await send('https://api.resend.com/emails', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(15_000),
        headers: { 'Authorization': `Bearer ${settings.key}`, 'Content-Type': 'application/json', 'Idempotency-Key': mail.key },
        body: JSON.stringify({
          from: settings.from,
          to: [mail.to],
          subject: mail.subject,
          html: mail.html,
          text: mail.text,
          ...(settings.replyTo ? { reply_to: settings.replyTo } : {}),
          headers: { 'List-Unsubscribe': `<${mail.unsubscribe}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
        }),
      })
    }
    catch {
      console.error('[pakske] mail failed: no answer from Resend')
      return 'stop'
    }
    if (response.ok) return 'sent'
    // The name of the error only: its message can repeat an address.
    const answer = await response.json().catch(() => null) as { name?: unknown } | null
    // The key was used for other words: that mail went out, and only its answer got lost.
    if (response.status === 409 && answer?.name === 'invalid_idempotent_request') return 'sent'
    console.error('[pakske] mail failed:', response.status, typeof answer?.name === 'string' ? answer.name : '')
    return [401, 403, 409, 429].includes(response.status) || response.status >= 500 ? 'stop' : 'refused'
  }
}

export interface MailSettings { key: string, from: string, site: string }

/** All three or nothing: without them the site sends no mail and offers none. */
export function mailSettings(): MailSettings | null {
  const { resendKey, from, siteUrl } = useRuntimeConfig().mail
  if (!resendKey || !from || !URL.canParse(siteUrl)) return null
  return { key: String(resendKey), from, site: new URL(siteUrl).origin }
}

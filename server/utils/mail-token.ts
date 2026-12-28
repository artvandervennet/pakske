import { createHmac, timingSafeEqual } from 'node:crypto'

/** What an unsubscribe link stops: the evening mail with unread notices, the yearly reminder, or the mails about new versions. */
export type MailKind = 'notices' | 'holiday' | 'changelog'

export interface MailStop { userId: number, createdAt: number, kind: MailKind }

const sign = (body: string, secret: string) => createHmac('sha256', secret).update(`unsubscribe:${body}`).digest('base64url')

/** It names the moment the account was made: after a restore its id can belong to someone else. */
export function mailToken(stop: MailStop, secret: string): string {
  const body = `${stop.userId}-${stop.createdAt}-${stop.kind}`
  return `${body}.${sign(body, secret)}`
}

export function readMailToken(token: string, secret: string): MailStop | null {
  const found = /^((\d{1,15})-(\d{1,15})-(notices|holiday|changelog))\.([\w-]{43})$/.exec(token)
  if (!found) return null
  if (!timingSafeEqual(Buffer.from(found[5]!), Buffer.from(sign(found[1]!, secret)))) return null
  return { userId: Number(found[2]), createdAt: Number(found[3]), kind: found[4] as MailKind }
}

export function mailSecret(): string {
  return String(useRuntimeConfig().appSecret)
}

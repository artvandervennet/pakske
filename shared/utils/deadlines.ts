import type { ReceivedGift } from '../schemas/list'
import { daysUntil, shortDay } from './day'

export const GIFT_NOTE_MAX = 500

export type Urgency = 'expired' | 'week' | 'month' | 'later'

/** Someone can still use it on the day itself. */
export function urgencyOf(useBy: string, today: string): Urgency {
  const days = daysUntil(useBy, today)
  if (days < 0) return 'expired'
  if (days <= 7) return 'week'
  return days <= 30 ? 'month' : 'later'
}

/** What still has to be used, the soonest first, and what is too late after all of those. */
export function deadlinesOf(gifts: ReceivedGift[], today: string): (ReceivedGift & { useBy: string })[] {
  const open = gifts.filter((gift): gift is ReceivedGift & { useBy: string } => gift.useBy !== null && !gift.used)
  const by = (a: { useBy: string, id: string }, b: { useBy: string, id: string }) => (a.useBy < b.useBy ? -1 : a.useBy > b.useBy ? 1 : a.id.localeCompare(b.id))
  return [
    ...open.filter(gift => gift.useBy >= today).sort(by),
    ...open.filter(gift => gift.useBy < today).sort((a, b) => by(b, a)),
  ]
}

/** For the home page: the first few that are not too late yet. */
export function nextDeadlines(gifts: ReceivedGift[], today: string, most = 3) {
  return deadlinesOf(gifts, today).filter(gift => gift.useBy >= today).slice(0, most)
}

/** Everything someone got, the newest first in the newest year first. What has no date comes last. */
export function byYear(gifts: ReceivedGift[]): { year: string | null, gifts: ReceivedGift[] }[] {
  const sorted = [...gifts].sort((a, b) => (b.receivedOn ?? '').localeCompare(a.receivedOn ?? '') || 0)
  const years = new Map<string | null, ReceivedGift[]>()
  for (const gift of sorted) {
    const year = gift.receivedOn?.slice(0, 4) ?? null
    years.set(year, [...(years.get(year) ?? []), gift])
  }
  return [...years].map(([year, of]) => ({ year, gifts: of }))
}

/** Who a gift is from, when it came and how many it was, the number first: “2× · van An · 24 december”. */
export function giftLine(gift: ReceivedGift, today: string, locale: string, t: (key: string, named: Record<string, unknown>) => string): string {
  return [
    gift.quantity > 1 && `${gift.quantity}×`,
    gift.from ? t('got.fromName', { name: gift.from }) : t('got.fromOpen', {}),
    gift.receivedOn && shortDay(gift.receivedOn, today, locale),
  ].filter(Boolean).join(' · ')
}

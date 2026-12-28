import { decimalsOf, DEFAULT_CURRENCY, PRICE_MAX_CENTS, priceCents, type Price } from './price'
import { PRICE_CURRENCIES } from './wish-edit'

export function viewerCurrency(chosen: string | null | undefined): string {
  return chosen && (PRICE_CURRENCIES as readonly string[]).includes(chosen) ? chosen : DEFAULT_CURRENCY
}

export interface Rates {
  date: string
  perEuro: Record<string, number>
}

export function ratesIn(xml: string): Rates | null {
  const date = /<Cube\s+time=['"](\d{4}-\d{2}-\d{2})['"]/.exec(xml)?.[1]
  if (!date) return null
  const perEuro: Record<string, number> = {}
  for (const [, currency, written] of xml.matchAll(/<Cube\s+currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g)) {
    const rate = Number(written)
    if (Number.isFinite(rate) && rate > 0) perEuro[currency!] = rate
  }
  return Object.keys(perEuro).length > 0 ? { date, perEuro } : null
}

function perEuro(currency: string, rates: Rates | null): number | null {
  if (currency === 'EUR') return 1
  const rate = rates?.perEuro[currency]
  return rate && rate > 0 ? rate : null
}

export function priceIn(price: Price, currency: string, rates: Rates | null): Price | null {
  if (price.currency === currency) return { cents: price.cents, currency }
  const from = perEuro(price.currency, rates)
  const to = perEuro(currency, rates)
  if (from === null || to === null) return null
  const amount = price.cents / 10 ** decimalsOf(price.currency) / from * to
  return { cents: Math.round(amount * 10 ** decimalsOf(currency)), currency }
}

export function shownPrice(price: Price, currency: string, rates: Rates | null): { price: Price, converted: boolean } {
  const own = price.currency === currency ? null : priceIn(price, currency, rates)
  return own ? { price: own, converted: true } : { price: { cents: price.cents, currency: price.currency }, converted: false }
}

/** In cents of the viewer's currency, both ends included. Null is no limit on that side. */
export interface BudgetRange { from: number | null, to: number | null }

export type Budget = BudgetRange & { currency: string }

/** `30` is up to 30, `20-50` between the two, `20-` from 20. */
export function readBudget(written: unknown, currency: string): BudgetRange {
  const none = { from: null, to: null }
  if (typeof written !== 'string' || !written.trim()) return none
  const parts = written.split('-').map(part => part.trim())
  if (parts.length > 2) return none
  const cents = parts.map(part => (part ? priceCents(part, currency) : null))
  if (parts.some((part, index) => part && cents[index] === null)) return none
  const [from, to] = parts.length === 1 ? [null, cents[0]!] : [cents[0]!, cents[1]!]
  return from !== null && to !== null && from > to ? { from: to, to: from } : { from: from || null, to }
}

export function writeBudget({ from, to }: BudgetRange, currency: string): string | undefined {
  const amount = (cents: number) => String(cents / 10 ** decimalsOf(currency))
  if (from === null) return to === null ? undefined : amount(to)
  return `${amount(from)}-${to === null ? '' : amount(to)}`
}

const ROUND = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5]

/**
 * The amounts a budget's thumbs stop at: round ones, further apart as they grow, from nothing up
 * to the first that covers the dearest wish. `also` are amounts that came with the address.
 */
export function budgetStops(dearest: number, currency: string, also: (number | null)[] = []): number[] {
  const one = 10 ** decimalsOf(currency)
  const stops = [0]
  if (dearest <= 10 * one) {
    for (let n = 1; stops.at(-1)! < dearest || n <= 2; n++) stops.push(n * one)
  }
  else {
    // A currency such as the yen counts in hundreds where the euro counts in ones.
    const start = (one === 1 && dearest > 1000 ? 1000 : 10) * one
    stops.push(start / 2)
    for (let size = start; stops.at(-1)! < dearest; size *= 10) {
      for (const step of ROUND) if (stops.at(-1)! < dearest) stops.push(step * size)
    }
  }
  const top = stops.at(-1)!
  return [...new Set([...stops, ...also.filter(cents => cents !== null && cents < top) as number[]])].sort((a, b) => a - b)
}

export function dearestOf(wishes: { price: Price | null }[], currency: string, rates: Rates | null): number | null {
  const all = wishes.flatMap(({ price }) => (price && priceIn(price, currency, rates)?.cents) || [])
  return all.length ? Math.min(Math.max(...all), PRICE_MAX_CENTS) : null
}

export type Fit = 'fits' | 'unknown' | 'outside'

export function fitOf(price: Price | null, budget: Budget, rates: Rates | null): Fit {
  const own = price ? priceIn(price, budget.currency, rates) : null
  if (own === null) return 'unknown'
  return own.cents >= (budget.from ?? 0) && own.cents <= (budget.to ?? Infinity) ? 'fits' : 'outside'
}

export function needsRates(wishes: { price: Price | null }[], currency: string): boolean {
  return wishes.some(wish => wish.price !== null && wish.price.currency !== currency)
}

export interface Budgeted<T> {
  wishes: T[]
  fits: number
  unknown: number
}

export function withinBudget<T extends { id: number, price: Price | null }>(
  wishes: T[],
  budget: Budget,
  rates: Rates | null,
  keep: (id: number) => boolean = () => false,
): Budgeted<T> {
  const by: Record<Fit, T[]> = { fits: [], unknown: [], outside: [] }
  for (const wish of wishes) by[fitOf(wish.price, budget, rates)].push(wish)
  return {
    wishes: [...by.fits, ...by.unknown, ...by.outside.filter(wish => keep(wish.id))],
    fits: by.fits.length,
    unknown: by.unknown.length,
  }
}

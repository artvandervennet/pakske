import { decimalsOf, DEFAULT_CURRENCY, type Price } from './price'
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

export type Fit = 'fits' | 'unknown' | 'over'

export function fitOf(price: Price | null, budget: Price, rates: Rates | null): Fit {
  const own = price ? priceIn(price, budget.currency, rates) : null
  if (own === null) return 'unknown'
  return own.cents <= budget.cents ? 'fits' : 'over'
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
  budget: Price,
  rates: Rates | null,
  keep: (id: number) => boolean = () => false,
): Budgeted<T> {
  const by: Record<Fit, T[]> = { fits: [], unknown: [], over: [] }
  for (const wish of wishes) by[fitOf(wish.price, budget, rates)].push(wish)
  return {
    wishes: [...by.fits, ...by.unknown, ...by.over.filter(wish => keep(wish.id))],
    fits: by.fits.length,
    unknown: by.unknown.length,
  }
}

// Prices in the viewer's own currency, and their budget on someone else's list. A wish keeps
// its price in the currency its owner or its shop gave it; what a person sees is that price in
// the currency they chose in Settings (euro without an account), through the European Central
// Bank's reference rates. A budget is an amount in that same currency.

import { decimalsOf, DEFAULT_CURRENCY, type Price } from './price'
import { PRICE_CURRENCIES } from './wish-edit'

/** The currency a person sees prices in: the one their account names, or euro. */
export function viewerCurrency(chosen: string | null | undefined): string {
  return chosen && (PRICE_CURRENCIES as readonly string[]).includes(chosen) ? chosen : DEFAULT_CURRENCY
}

/** The reference rates of one day: how much of each currency one euro is. */
export interface Rates {
  /** The day the rates are of, as the bank writes it: "2026-12-04". */
  date: string
  /** By ISO 4217 code, in capitals. The euro itself is not among them. */
  perEuro: Record<string, number>
}

/**
 * The rates in the file the bank publishes each working day (`eurofxref-daily.xml`), or null
 * when the text is not that file. A rate that is no number above zero is left out.
 */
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

/** How much of a currency one euro is: 1 for the euro itself, null without a rate. */
function perEuro(currency: string, rates: Rates | null): number | null {
  if (currency === 'EUR') return 1
  const rate = rates?.perEuro[currency]
  return rate && rate > 0 ? rate : null
}

/**
 * A price in another currency, or null when one of the two has no rate. A price counts in its
 * currency's own smallest unit: 1500 is fifteen dollars, and fifteen hundred yen.
 */
export function priceIn(price: Price, currency: string, rates: Rates | null): Price | null {
  if (price.currency === currency) return { cents: price.cents, currency }
  const from = perEuro(price.currency, rates)
  const to = perEuro(currency, rates)
  if (from === null || to === null) return null
  const amount = price.cents / 10 ** decimalsOf(price.currency) / from * to
  return { cents: Math.round(amount * 10 ** decimalsOf(currency)), currency }
}

/**
 * A price as a person is shown it: in their currency, with `converted` when that is not the
 * currency the wish has it in. A price that can't be converted is shown as it is.
 */
export function shownPrice(price: Price, currency: string, rates: Rates | null): { price: Price, converted: boolean } {
  const own = price.currency === currency ? null : priceIn(price, currency, rates)
  return own ? { price: own, converted: true } : { price: { cents: price.cents, currency: price.currency }, converted: false }
}

/**
 * How a wish stands to a budget in `currency`: it `fits` when one piece costs no more, it is
 * `over` when it costs more, and `unknown` when it has no price or one that can't be compared.
 */
export type Fit = 'fits' | 'unknown' | 'over'

export function fitOf(price: Price | null, budget: Price, rates: Rates | null): Fit {
  const own = price ? priceIn(price, budget.currency, rates) : null
  if (own === null) return 'unknown'
  return own.cents <= budget.cents ? 'fits' : 'over'
}

/** Whether these wishes need rates for someone who sees prices in `currency`: one is priced in another. */
export function needsRates(wishes: { price: Price | null }[], currency: string): boolean {
  return wishes.some(wish => wish.price !== null && wish.price.currency !== currency)
}

/** One group of wishes as a budget leaves it. */
export interface Budgeted<T> {
  /** The wishes that fit, in the order given, then the ones nobody can say it of, then the ones kept anyway. */
  wishes: T[]
  fits: number
  unknown: number
}

/**
 * The wishes a budget shows. One that costs more is left out, unless `keep` says it stays: a
 * card that is open doesn't go while someone reads it.
 */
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

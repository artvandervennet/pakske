// What a wish costs: an amount in the smallest unit of its currency (cents for euro), so no sum
// or comparison ever goes through a fraction. The same reading serves what a shop's page says
// and what an owner types.

export interface Price {
  /** In the currency's smallest unit: cents for euro, whole yen for yen. */
  cents: number
  /** ISO 4217, in capitals. */
  currency: string
}

/** The highest price a wish can have: 9 999 999,99 in a currency with cents. */
export const PRICE_MAX_CENTS = 999_999_999

/** The currency of a price an owner types on a wish that has none yet. */
export const DEFAULT_CURRENCY = 'EUR'

/** Whether this is a currency's code as a price holds it. */
export function isCurrency(code: unknown): code is string {
  return typeof code === 'string' && /^[A-Z]{3}$/.test(code)
}

/** How many digits a currency has after its decimal mark: 2 for euro, none for yen. */
export function decimalsOf(currency: string): number {
  return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2
}

/**
 * An amount in the currency's smallest unit, or null when it is no amount, negative, or more
 * than a price can be.
 *
 * A text may use a point or a comma for the cents and the other for the thousands, with the
 * currency's sign or code around it. One mark followed by exactly three digits is read as
 * thousands ("1.299" is 1299), unless `decimal` names the mark that is the decimal one: a
 * shop's data writes "1.299" for one euro thirty.
 */
export function priceCents(amount: string | number, currency: string, how: { decimal?: '.' | ',' } = {}): number | null {
  if (!isCurrency(currency)) return null
  const decimals = decimalsOf(currency)
  const value = typeof amount === 'number' ? amount : numberIn(amount, decimals, how.decimal)
  if (value === null || !Number.isFinite(value) || value < 0) return null
  const cents = Math.round(value * 10 ** decimals)
  return cents <= PRICE_MAX_CENTS ? cents : null
}

/** The number a written amount says, or null. */
function numberIn(written: string, decimals: number, decimal?: '.' | ','): number | null {
  const text = written
    .replace(/[\s  ']/g, '')
    .replace(/^(?:[A-Za-z]{3}|[€$£¥])/, '')
    .replace(/(?:[A-Za-z]{3}|[€$£¥])$/, '')
  if (!/^\d[\d.,]*$/.test(text) || /[.,]$/.test(text)) return null

  let mark = decimal ?? null
  if (!mark) {
    const last = Math.max(text.lastIndexOf('.'), text.lastIndexOf(','))
    if (last >= 0) {
      const sign = text[last] as '.' | ','
      const other = sign === '.' ? ',' : '.'
      const once = text.indexOf(sign) === last
      const after = text.length - last - 1
      // With both marks the last is the decimal one. Alone, a mark that comes back, or that
      // has three digits after it where the currency has fewer, groups thousands.
      if (text.includes(other)) mark = once ? sign : null
      else mark = once && !(after === 3 && decimals !== 3) ? sign : null
    }
  }
  const group = mark === '.' ? ',' : mark === ',' ? '.' : null
  const [whole, fraction, ...rest] = mark ? text.split(mark) : [text]
  if (rest.length > 0 || fraction === '') return null
  const digits = group ? whole!.split(group) : whole!.split(/[.,]/)
  // Thousands come in threes after the first group.
  if (digits.length > 1 && (digits[0]!.length > 3 || digits[0] === '' || digits.slice(1).some(part => part.length !== 3))) return null
  return Number(`${digits.join('')}.${fraction ?? '0'}`)
}

/** The amount as data writes it, whatever the language: "49.99". */
export function plainAmount(price: Price): string {
  return (price.cents / 10 ** decimalsOf(price.currency)).toFixed(decimalsOf(price.currency))
}

/** A price in the reader's language, with its currency: "€ 49,99". */
export function formatPrice(price: Price, locale: string): string {
  const decimals = decimalsOf(price.currency)
  return new Intl.NumberFormat(locale, { style: 'currency', currency: price.currency }).format(price.cents / 10 ** decimals)
}

/** The amount alone, as the field an owner types in holds it: "49,99". */
export function priceText(price: Price, locale: string): string {
  const decimals = decimalsOf(price.currency)
  return new Intl.NumberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: false })
    .format(price.cents / 10 ** decimals)
}

/** The sign a language writes a currency with: "€", or the code where it has none. */
export function currencySign(currency: string, locale: string): string {
  const parts = new Intl.NumberFormat(locale, { style: 'currency', currency }).formatToParts(0)
  return parts.find(part => part.type === 'currency')?.value ?? currency
}

export interface Price {
  cents: number
  currency: string
}

export const PRICE_MAX_CENTS = 999_999_999

export const DEFAULT_CURRENCY = 'EUR'

export function isCurrency(code: unknown): code is string {
  return typeof code === 'string' && /^[A-Z]{3}$/.test(code)
}

export function decimalsOf(currency: string): number {
  return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2
}

export function priceCents(amount: string | number, currency: string, how: { decimal?: '.' | ',' } = {}): number | null {
  if (!isCurrency(currency)) return null
  const decimals = decimalsOf(currency)
  const value = typeof amount === 'number' ? amount : numberIn(amount, decimals, how.decimal)
  if (value === null || !Number.isFinite(value) || value < 0) return null
  const cents = Math.round(value * 10 ** decimals)
  return cents <= PRICE_MAX_CENTS ? cents : null
}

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
  if (digits.length > 1 && (digits[0]!.length > 3 || digits[0] === '' || digits.slice(1).some(part => part.length !== 3))) return null
  return Number(`${digits.join('')}.${fraction ?? '0'}`)
}

export function plainAmount(price: Price): string {
  return (price.cents / 10 ** decimalsOf(price.currency)).toFixed(decimalsOf(price.currency))
}

/** `whole` leaves the cents out where there are none: € 20 and not € 20,00. */
export function formatPrice(price: Price, locale: string, how: { whole?: boolean } = {}): string {
  const decimals = decimalsOf(price.currency)
  const short = how.whole && price.cents % 10 ** decimals === 0 ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : {}
  return new Intl.NumberFormat(locale, { style: 'currency', currency: price.currency, ...short }).format(price.cents / 10 ** decimals)
}

export function priceText(price: Price, locale: string): string {
  const decimals = decimalsOf(price.currency)
  return new Intl.NumberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: false })
    .format(price.cents / 10 ** decimals)
}

export function currencySign(currency: string, locale: string): string {
  const parts = new Intl.NumberFormat(locale, { style: 'currency', currency }).formatToParts(0)
  return parts.find(part => part.type === 'currency')?.value ?? currency
}

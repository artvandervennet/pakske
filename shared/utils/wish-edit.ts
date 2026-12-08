import type { PublicWish } from '../schemas/list'
import { plainAmount, type Price, priceCents } from './price'

export type WishTextField = 'title' | 'description'
export type WishChange = Partial<Pick<PublicWish, WishTextField | 'quantity' | 'urls'>> & { price?: Price | null }

export const MAX_LINKS = 5

export const WISH_TITLE_MAX = 200

export function savedText(wish: Pick<PublicWish, WishTextField>, field: WishTextField): string {
  return wish[field] ?? ''
}

export function oneLine(text: string): string {
  return text.replace(/\s*[\r\n]+\s*/g, ' ')
}

export function cleanText(text: string, kind: 'line' | 'text' | 'url'): string {
  return (kind === 'line' ? oneLine(text) : text).trim()
}

/** A field left as it was never sends, so it can't overwrite a change made elsewhere meanwhile. */
export function commitAction(
  field: { draft: string, atFocus: string, failedText: string | null },
  how: 'enter' | 'blur',
): 'send' | 'adopt' | 'keep' {
  if (field.failedText !== null) {
    if (field.draft !== field.failedText || how === 'enter') return 'send'
    return 'keep'
  }
  return field.draft === field.atFocus ? 'adopt' : 'send'
}

/** An emptied title is sent, so the server's "fill this in" shows beside it. */
export function fieldChange(field: WishTextField, text: string, saved: string): WishChange | null {
  const value = cleanText(text, field === 'title' ? 'line' : 'text')
  if (value === saved) return null
  return field === 'title' ? { title: value } : { [field]: value || null }
}

export function linkChange(saved: readonly string[], index: number, text: string): { urls: string[] } | null {
  const value = cleanText(text, 'url')
  if (value === (saved[index] ?? '')) return null
  const urls = [...saved]
  if (value) urls[index] = value
  else urls.splice(index, 1)
  return { urls }
}

export function linkRemoval(saved: readonly string[], index: number): { urls: string[] } {
  return { urls: saved.filter((_, at) => at !== index) }
}

export function amountChange(saved: number | null, wanted: number | null): WishChange | null {
  return wanted === saved ? null : { quantity: wanted }
}

export function priceChange(text: string, saved: string, currency: string): WishChange | 'invalid' | null {
  const value = cleanText(text, 'line')
  if (value === saved) return null
  if (!value) return { price: null }
  const cents = priceCents(value, currency)
  return cents === null ? 'invalid' : { price: { cents, currency } }
}

export const PRICE_CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'SEK', 'NOK', 'DKK', 'PLN', 'CAD', 'AUD', 'JPY'] as const

export function currencyChoices(current: string): string[] {
  return (PRICE_CURRENCIES as readonly string[]).includes(current) ? [...PRICE_CURRENCIES] : [...PRICE_CURRENCIES, current]
}

export function currencyChange(saved: Price | null, currency: string): WishChange | 'invalid' | null {
  if (!saved || saved.currency === currency) return null
  const cents = priceCents(Number(plainAmount(saved)), currency)
  return cents === null ? 'invalid' : { price: { cents, currency } }
}

export function stepAmount(amount: number, step: 1 | -1): number {
  return Math.min(999, Math.max(1, amount + step))
}

export function followsSaved(field: { focused: boolean, saving: boolean, failed: boolean }): boolean {
  return !field.focused && !field.saving && !field.failed
}

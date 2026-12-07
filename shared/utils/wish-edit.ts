import type { PublicWish } from '../schemas/list'
import { plainAmount, type Price, priceCents } from './price'

// What an owner's row sends when a field of the wish is edited in place. Each field saves on
// its own, with only that field in the PATCH, so a save never overwrites another field with
// what the row happened to hold.

export type WishTextField = 'title' | 'description'
/** A price goes out as the amount and its currency alone: whether it came from a link is the server's to say. */
export type WishChange = Partial<Pick<PublicWish, WishTextField | 'quantity' | 'urls'>> & { price?: Price | null }

/** How many links a wish can have. */
export const MAX_LINKS = 5

/** How long a wish's title can be. What doesn't fit belongs in its description. */
export const WISH_TITLE_MAX = 200

/** The saved text a field shows, and what Escape puts back. */
export function savedText(wish: Pick<PublicWish, WishTextField>, field: WishTextField): string {
  return wish[field] ?? ''
}

/** A title on one line: where a line ended (typed or pasted), a space. */
export function oneLine(text: string): string {
  return text.replace(/\s*[\r\n]+\s*/g, ' ')
}

/**
 * The text a field holds once it is saved: what was sent, as the server keeps it (trimmed;
 * a title on one line). A field shows this from the moment the save worked, also when the
 * refresh after it fails.
 */
export function cleanText(text: string, kind: 'line' | 'text' | 'url'): string {
  return (kind === 'line' ? oneLine(text) : text).trim()
}

/**
 * What leaving a field, or Enter, does with what it holds:
 *   send   a change since the field got the focus (or since its save failed) goes out
 *   adopt  nothing was changed: take the list's value, which may be newer than the field's
 *   keep   a failed text, left unchanged: it stays, with its reason; Enter tries it again
 * A field left as it was never sends, so it can't overwrite a change made elsewhere meanwhile.
 */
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

/**
 * The PATCH body for what a field holds, or null when it says what is saved already (spaces
 * around it don't count, as the server trims them). `saved` is the field's saved text. An
 * emptied text is cleared; an emptied title is sent, so the server's "fill this in" shows
 * beside it.
 */
export function fieldChange(field: WishTextField, text: string, saved: string): WishChange | null {
  const value = cleanText(text, field === 'title' ? 'line' : 'text')
  if (value === saved) return null
  return field === 'title' ? { title: value } : { [field]: value || null }
}

/**
 * The PATCH body for what the field of one link holds, or null when it says what is saved
 * already. The links save as one list, so the body is the whole list with this one changed.
 * `index` is the link's place, or the list's length for a new one. An emptied field takes its
 * link off the list, and an empty new one adds nothing.
 */
export function linkChange(saved: readonly string[], index: number, text: string): { urls: string[] } | null {
  const value = cleanText(text, 'url')
  if (value === (saved[index] ?? '')) return null
  const urls = [...saved]
  if (value) urls[index] = value
  else urls.splice(index, 1)
  return { urls }
}

/** The PATCH body that takes one link off the list. */
export function linkRemoval(saved: readonly string[], index: number): { urls: string[] } {
  return { urls: saved.filter((_, at) => at !== index) }
}

/** The PATCH body for an amount (null: no limit), or null when it is the saved one. */
export function amountChange(saved: number | null, wanted: number | null): WishChange | null {
  return wanted === saved ? null : { quantity: wanted }
}

/**
 * The PATCH body for what the price field holds, or null when it says what is saved already.
 * `saved` is the field's saved text and `currency` the one the amount is in. An emptied field
 * takes the price off. 'invalid' when what was typed is no amount: nothing is sent then.
 */
export function priceChange(text: string, saved: string, currency: string): WishChange | 'invalid' | null {
  const value = cleanText(text, 'line')
  if (value === saved) return null
  if (!value) return { price: null }
  const cents = priceCents(value, currency)
  return cents === null ? 'invalid' : { price: { cents, currency } }
}

/** The currencies the price field offers, euro first: the ones the shops people here link to sell in. */
export const PRICE_CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'SEK', 'NOK', 'DKK', 'PLN', 'CAD', 'AUD', 'JPY'] as const

/** The currencies to choose from for a wish: the usual ones, and the wish's own when a shop gave it another. */
export function currencyChoices(current: string): string[] {
  return (PRICE_CURRENCIES as readonly string[]).includes(current) ? [...PRICE_CURRENCIES] : [...PRICE_CURRENCIES, current]
}

/**
 * The PATCH body for another currency on the price a wish has: the same amount, in that
 * currency, and nothing is converted. Null when the wish has no price, or has it in that
 * currency already. An amount with cents becomes a whole one in a currency without them.
 */
export function currencyChange(saved: Price | null, currency: string): WishChange | 'invalid' | null {
  if (!saved || saved.currency === currency) return null
  const cents = priceCents(Number(plainAmount(saved)), currency)
  return cents === null ? 'invalid' : { price: { cents, currency } }
}

/** One step of the stepper, within what the server accepts. */
export function stepAmount(amount: number, step: 1 | -1): number {
  return Math.min(999, Math.max(1, amount + step))
}

/**
 * Whether a field takes the value of a refreshed list. Not while it has the focus, while its
 * save is on the way, or while a failed save waits: each time it holds what was typed.
 */
export function followsSaved(field: { focused: boolean, saving: boolean, failed: boolean }): boolean {
  return !field.focused && !field.saving && !field.failed
}

import { isCurrency, type Price, priceCents } from '../../shared/utils/price'
import { attributesAt, ownMarkup } from './link-cover'

// What a shop's page says its product costs, read from what the page tells search engines and
// the sites that show its link. Nothing is taken from the text people read: a page is full of
// amounts, and only these fields say which one is the price.

const PRODUCT_TYPES = new Set(['product', 'productgroup', 'individualproduct', 'book'])

/** A field of something a page's data holds; undefined where it isn't an object. */
function field(value: unknown, key: string): unknown {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>)[key] : undefined
}

/**
 * The products a page describes to search engines (JSON-LD), in the page's order: on their own,
 * among other things, in a `@graph`, or as what the page is about. Data that isn't JSON after
 * all is skipped. Each script is skipped as a whole, so every character of the page is looked
 * at once.
 */
export function productsIn(html: string): unknown[] {
  const found: unknown[] = []
  const collect = (data: unknown, depth: number): void => {
    if (!data || typeof data !== 'object' || depth > 3 || found.length >= 20) return
    if (Array.isArray(data)) {
      for (const part of data.slice(0, 50)) collect(part, depth + 1)
      return
    }
    const types = [field(data, '@type')].flat().filter(type => typeof type === 'string').map(type => type.toLowerCase())
    if (types.some(type => PRODUCT_TYPES.has(type))) found.push(data)
    collect(field(data, '@graph'), depth + 1)
    collect(field(data, 'mainEntity'), depth + 1)
  }
  const opener = /<script(?=[\s/>])/gi
  const closer = /<\/script\s*>/gi
  let read = 0
  for (let match = opener.exec(html); match && read < 20; match = opener.exec(html)) {
    const parsed = attributesAt(html, opener.lastIndex)
    if (!parsed) break
    closer.lastIndex = parsed.end
    const close = closer.exec(html)
    if (!close) break
    opener.lastIndex = closer.lastIndex
    if (parsed.attributes.get('type')?.trim().toLowerCase() !== 'application/ld+json') continue
    read++
    try {
      collect(JSON.parse(html.slice(parsed.end, close.index)), 0)
    }
    catch { /* not JSON after all: on to the next one */ }
  }
  return found
}

/**
 * An amount and a currency as a page gives them, as a price. Null without a currency: the
 * server doesn't guess one. A page's data should write a point for the cents; a comma is read
 * where that gives no amount.
 */
function asPrice(amount: unknown, currency: unknown): Price | null {
  if (typeof currency !== 'string') return null
  const code = currency.trim().toUpperCase()
  if (!isCurrency(code)) return null
  let cents: number | null = null
  if (typeof amount === 'number') cents = priceCents(amount, code)
  else if (typeof amount === 'string') cents = priceCents(amount, code, { decimal: '.' }) ?? priceCents(amount, code)
  return cents === null ? null : { cents, currency: code }
}

/** The price of one offer: its own, the lowest of an offer that covers several, or the one it spells out apart. */
function offerPrice(offer: unknown): Price | null {
  const currency = field(offer, 'priceCurrency')
  const apart = [field(offer, 'priceSpecification')].flat()[0]
  return asPrice(field(offer, 'price'), currency)
    ?? asPrice(field(offer, 'lowPrice'), currency)
    ?? asPrice(field(apart, 'price'), field(apart, 'priceCurrency') ?? currency)
}

/** The price of a product in a page's data: its first offer that names one, else its first variant's. */
function productPrice(product: unknown, depth = 0): Price | null {
  for (const offer of [field(product, 'offers')].flat().slice(0, 20)) {
    const price = offerPrice(offer)
    if (price) return price
  }
  if (depth > 0) return null
  for (const variant of [field(product, 'hasVariant')].flat().slice(0, 20)) {
    const price = productPrice(variant, depth + 1)
    if (price) return price
  }
  return null
}

/** Where a page's tags may name its price, as an amount and its currency. */
const PRICE_TAGS = [
  ['product:price:amount', 'product:price:currency'],
  ['og:price:amount', 'og:price:currency'],
  ['price', 'pricecurrency'],
] as const

/**
 * What the product on a page costs, or null when the page doesn't say: from its JSON-LD, else
 * from its `product:price`, `og:price` or `itemprop="price"` tags.
 */
export function pagePrice(html: string): Price | null {
  for (const product of productsIn(html)) {
    const price = productPrice(product)
    if (price) return price
  }
  const markup = ownMarkup(html)
  const found = new Map<string, string>()
  const tag = /<meta(?=[\s/>])/gi
  for (let match = tag.exec(markup); match; match = tag.exec(markup)) {
    const parsed = attributesAt(markup, tag.lastIndex)
    if (!parsed) break
    tag.lastIndex = parsed.end
    const { attributes } = parsed
    const name = (attributes.get('property') ?? attributes.get('name') ?? attributes.get('itemprop'))?.trim().toLowerCase()
    const value = attributes.get('content')
    if (name && value !== undefined && !found.has(name)) found.set(name, value)
  }
  for (const [amount, currency] of PRICE_TAGS) {
    const price = asPrice(found.get(amount), found.get(currency))
    if (price) return price
  }
  return null
}

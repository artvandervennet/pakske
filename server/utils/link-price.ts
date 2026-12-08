import { isCurrency, type Price, priceCents } from '../../shared/utils/price'
import { attributesAt, ownMarkup } from './link-cover'

const PRODUCT_TYPES = new Set(['product', 'productgroup', 'individualproduct', 'book'])

function field(value: unknown, key: string): unknown {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>)[key] : undefined
}

/** Each script is skipped as a whole, so every character of the page is looked at once. */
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
    catch {}
  }
  return found
}

function asPrice(amount: unknown, currency: unknown): Price | null {
  if (typeof currency !== 'string') return null
  const code = currency.trim().toUpperCase()
  if (!isCurrency(code)) return null
  let cents: number | null = null
  if (typeof amount === 'number') cents = priceCents(amount, code)
  else if (typeof amount === 'string') cents = priceCents(amount, code, { decimal: '.' }) ?? priceCents(amount, code)
  return cents === null ? null : { cents, currency: code }
}

function offerPrice(offer: unknown): Price | null {
  const currency = field(offer, 'priceCurrency')
  const apart = [field(offer, 'priceSpecification')].flat()[0]
  return asPrice(field(offer, 'price'), currency)
    ?? asPrice(field(offer, 'lowPrice'), currency)
    ?? asPrice(field(apart, 'price'), field(apart, 'priceCurrency') ?? currency)
}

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

const PRICE_TAGS = [
  ['product:price:amount', 'product:price:currency'],
  ['og:price:amount', 'og:price:currency'],
  ['price', 'pricecurrency'],
] as const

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

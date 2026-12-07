import { priceCents, type Price } from '../../shared/utils/price'
import { WISH_TITLE_MAX } from '../../shared/utils/wish-edit'

// What bol.com says of one of its products, asked the way bol.com offers it: its Marketing
// Catalog API, for members of its partner programme. bol.com turns the server away from the
// pages of its products (guarded-fetch.ts gets "access blocked"), so a link to one gets its
// name, picture and price here, and only when the site has the keys of a partner account
// (NUXT_BOL_CLIENT_ID and NUXT_BOL_CLIENT_SECRET). Without them a bol.com link gives nothing,
// as before. The API's reference: https://api.bol.com/marketing/docs/catalog-api/

/** A product at bol.com, as its page's address names it: its id, and the country and language of that page. */
export interface BolLink { id: string, country: 'NL' | 'BE', language: 'nl' | 'fr' }

const BOL_PRODUCT = /^\/(nl|be)\/(nl|fr)\/p\/[^/]+\/(\d{6,20})(?:\/|$)/i

/** Whether a link is the page of a product at bol.com. */
export function bolProductOf(link: URL): BolLink | null {
  const host = link.hostname.toLowerCase()
  if (host !== 'www.bol.com' && host !== 'bol.com') return null
  const found = BOL_PRODUCT.exec(link.pathname)
  if (!found) return null
  return { id: found[3]!, country: found[1]!.toUpperCase() as BolLink['country'], language: found[2]!.toLowerCase() as BolLink['language'] }
}

/** What the API gave of a product. `image` is the address of its picture, still to be fetched. */
export interface BolProduct { title: string | null, price: Price | null, image: string | null }

/** Reads a product at bol.com, within the time `signal` gives it. Throws when bol.com gives nothing. */
export type BolReader = (link: BolLink, signal: AbortSignal) => Promise<BolProduct>

const field = (value: unknown, key: string): unknown =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>)[key] : undefined

/**
 * The product in an answer of the API. bol.com sells in the Netherlands and Belgium and names
 * an amount without a currency: it is in euro. A picture counts only over https.
 */
export function bolProduct(answer: unknown): BolProduct {
  const name = field(answer, 'title')
  const title = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, WISH_TITLE_MAX).trim() : ''
  const amount = field(field(answer, 'offer'), 'price')
  const cents = typeof amount === 'number' && Number.isFinite(amount) && amount > 0 ? priceCents(amount, 'EUR') : null
  const picture = field(field(answer, 'image'), 'url')
  let image: string | null = null
  if (typeof picture === 'string') {
    try {
      const url = new URL(picture)
      if (url.protocol === 'https:') image = url.href
    }
    catch { /* no picture then */ }
  }
  return { title: title || null, price: cents === null ? null : { cents, currency: 'EUR' }, image }
}

const TOKEN_URL = 'https://login.bol.com/token?grant_type=client_credentials'
const API = 'https://api.bol.com/marketing/catalog/v1'

/**
 * A reader that asks the API with a partner account's keys. A token is asked for once and used
 * until shortly before it ends, as bol.com requires: asking one per request gets an address banned.
 * `send` and `now` are the tests' way in.
 */
export function bolReader(clientId: string, clientSecret: string, send: typeof fetch = fetch, now: () => number = Date.now): BolReader {
  let token: { value: string, until: number } | null = null
  let asking: Promise<string> | null = null

  async function json(url: string, headers: Record<string, string>, signal: AbortSignal, method = 'GET'): Promise<unknown> {
    // Only to bol.com's own two names, and nowhere they might send the request on to.
    const response = await send(url, { method, headers: { Accept: 'application/json', ...headers }, signal, redirect: 'error' })
    if (!response.ok) throw new Error(`bol.com answered ${response.status}`)
    return response.json()
  }

  function bearer(signal: AbortSignal): Promise<string> {
    if (token && token.until > now()) return Promise.resolve(token.value)
    asking ??= json(TOKEN_URL, {
      'Authorization': `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
      'Content-Length': '0',
    }, signal, 'POST').then((answer) => {
      const value = field(answer, 'access_token')
      const seconds = field(answer, 'expires_in')
      if (typeof value !== 'string' || !value) throw new Error('bol.com gave no token')
      // Half a minute early, so a token never ends between asking and using it.
      token = { value, until: now() + (typeof seconds === 'number' ? Math.max(0, seconds - 30) : 0) * 1000 }
      return value
    }).finally(() => {
      asking = null
    })
    return asking
  }

  return async (link, signal) => {
    const authorised = { Authorization: `Bearer ${await bearer(signal)}` }
    // The API knows a product by its EAN; a page's address names bol.com's own id.
    const ean = field(await json(`${API}/products/${link.id}/to-ean`, authorised, signal), 'ean')
    if (typeof ean !== 'string' || !/^\d{13}$/.test(ean)) throw new Error('bol.com gave no EAN')
    const product = await json(`${API}/products/${ean}?country-code=${link.country}&include-image=true&include-offer=true`,
      { ...authorised, 'Accept-Language': link.language }, signal)
    return bolProduct(product)
  }
}

let configured: { key: string, reader: BolReader } | null = null

/** The reader with this site's own keys, or null when it has none. One for the whole site, so its token is shared. */
export function siteBolReader(): BolReader | null {
  const { clientId, clientSecret } = useRuntimeConfig().bol ?? {}
  if (!clientId || !clientSecret) return null
  const key = `${clientId}:${clientSecret}`
  if (configured?.key !== key) configured = { key, reader: bolReader(clientId, clientSecret) }
  return configured.reader
}

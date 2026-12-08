import { priceCents, type Price } from '../../shared/utils/price'
import { WISH_TITLE_MAX } from '../../shared/utils/wish-edit'

export interface BolLink { id: string, country: 'NL' | 'BE', language: 'nl' | 'fr' }

const BOL_PRODUCT = /^\/(nl|be)\/(nl|fr)\/p\/[^/]+\/(\d{6,20})(?:\/|$)/i

export function bolProductOf(link: URL): BolLink | null {
  const host = link.hostname.toLowerCase()
  if (host !== 'www.bol.com' && host !== 'bol.com') return null
  const found = BOL_PRODUCT.exec(link.pathname)
  if (!found) return null
  return { id: found[3]!, country: found[1]!.toUpperCase() as BolLink['country'], language: found[2]!.toLowerCase() as BolLink['language'] }
}

export interface BolProduct { title: string | null, price: Price | null, image: string | null }

export type BolReader = (link: BolLink, signal: AbortSignal) => Promise<BolProduct>

const field = (value: unknown, key: string): unknown =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>)[key] : undefined

/** bol.com names an amount without a currency: it is in euro. */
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
    catch {}
  }
  return { title: title || null, price: cents === null ? null : { cents, currency: 'EUR' }, image }
}

const TOKEN_URL = 'https://login.bol.com/token?grant_type=client_credentials'
const API = 'https://api.bol.com/marketing/catalog/v1'

/** A token is used until shortly before it ends, as bol.com requires: asking one per request gets an address banned. */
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
    const ean = field(await json(`${API}/products/${link.id}/to-ean`, authorised, signal), 'ean')
    if (typeof ean !== 'string' || !/^\d{13}$/.test(ean)) throw new Error('bol.com gave no EAN')
    const product = await json(`${API}/products/${ean}?country-code=${link.country}&include-image=true&include-offer=true`,
      { ...authorised, 'Accept-Language': link.language }, signal)
    return bolProduct(product)
  }
}

let configured: { key: string, reader: BolReader } | null = null

/** One for the whole site, so its token is shared. */
export function siteBolReader(): BolReader | null {
  const { clientId, clientSecret } = useRuntimeConfig().bol ?? {}
  if (!clientId || !clientSecret) return null
  const key = `${clientId}:${clientSecret}`
  if (configured?.key !== key) configured = { key, reader: bolReader(clientId, clientSecret) }
  return configured.reader
}

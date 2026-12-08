import { priceCents, type Price } from '../../shared/utils/price'
import { WISH_TITLE_MAX } from '../../shared/utils/wish-edit'
import { IMPORT_MAX, type ImportItem, type ImportRead } from '../../shared/utils/wish-import'
import { type Fetching, type FetchOptions, guardedGet, remembering, sooner, strictPolicy, withinTime } from './guarded-fetch'
import { type BolReader, bolProductOf, siteBolReader } from './bol-product'
import { attributesAt, coverAddress, decodeEntities, ownMarkup } from './link-cover'
import { pagePrice, productsIn } from './link-price'

// Nothing here poses as a browser to get what a shop refuses. bol.com refuses its product pages
// ("access blocked", November 2026), so a wish from a shared bol.com list takes its picture from the list.

function field(value: unknown, ...path: string[]): unknown {
  let at = value
  for (const key of path) {
    if (!at || typeof at !== 'object' || Array.isArray(at)) return undefined
    at = (at as Record<string, unknown>)[key]
  }
  return at
}

function asTitle(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const title = value.replace(/\s+/g, ' ').trim()
  if (!title) return null
  if (title.length <= WISH_TITLE_MAX) return title
  // Not cut in the middle of a character that takes two places.
  return `${title.slice(0, WISH_TITLE_MAX - 1).replace(/[\uD800-\uDBFF]$/, '').trimEnd()}…`
}

function asLink(value: unknown, base: string): URL | null {
  if (typeof value !== 'string' || !value.trim()) return null
  try {
    const url = new URL(value.trim(), base)
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.href.length <= 2000 ? url : null
  }
  catch {
    return null
  }
}

export interface ShopPage { items: ImportItem[], total: number | null, next: string | null }

export function linksIn(text: string): string[] {
  const found: string[] = []
  for (const match of text.matchAll(/https?:\/\/[^\s<>"'`]+/gi)) {
    const link = asLink(match[0].replace(/[.,;:!?)\]}]+$/, ''), match[0])
    if (!link || found.includes(link.href)) continue
    found.push(link.href)
    if (found.length === IMPORT_MAX) break
  }
  return found
}

export type ShopList
  = | { shop: 'bol', page: string, id: string, api: string }
    | { shop: 'amazon', page: string }

const BOL_LIST = /^\/(nl|be)\/nl\/(?:lijstjes\/)?verlanglijstje\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/?$/i
const AMAZON_HOST = /^(?:www\.)?amazon\.(nl|com\.be|de|fr|co\.uk|com|es|it)$/
const AMAZON_LIST = /\/hz\/wishlist\/ls\/([A-Z0-9]{6,20})(?:\/|$)/

export function shopListOf(link: URL): ShopList | null {
  const host = link.hostname.toLowerCase()
  if (host === 'www.bol.com' || host === 'bol.com') {
    const list = BOL_LIST.exec(link.pathname)
    if (!list) return null
    const id = list[2]!.toLowerCase()
    return { shop: 'bol', id, page: `https://www.bol.com/${list[1]!.toLowerCase()}/nl/verlanglijstje/${id}/`, api: 'https://www.bol.com/api/graphql' }
  }
  if (AMAZON_HOST.test(host)) {
    const list = AMAZON_LIST.exec(link.pathname)
    return list ? { shop: 'amazon', page: `https://${host.replace(/^(?!www\.)/, 'www.')}/hz/wishlist/ls/${list[1]}` } : null
  }
  return null
}

function routerData(html: string): unknown[] | null {
  let stream = ''
  for (const match of html.matchAll(/streamController\.enqueue\(("(?:[^"\\]|\\.)*")\)/g)) {
    try {
      stream += JSON.parse(match[1]!)
    }
    catch {
      return null
    }
  }
  try {
    const values: unknown = JSON.parse(stream.split('\n', 1)[0]!)
    return Array.isArray(values) ? values : null
  }
  catch {
    return null
  }
}

/**
 * React Router's "turbo-stream" format: a negative place is a value that isn't there (-5 is null),
 * and an array that starts with a text is one of the format's own types, read as nothing here.
 */
function unflattened(values: unknown[]): unknown {
  const done = new Map<number, unknown>()
  const at = (place: unknown, depth: number): unknown => {
    if (typeof place !== 'number' || !Number.isInteger(place) || place >= values.length || depth > 40) return undefined
    if (place < 0) return place === -5 ? null : undefined
    if (done.has(place)) return done.get(place)
    const value = values[place]
    if (Array.isArray(value)) {
      if (typeof value[0] === 'string') return undefined
      const list: unknown[] = []
      done.set(place, list)
      for (const part of value) list.push(at(part, depth + 1))
      return list
    }
    if (value && typeof value === 'object') {
      // Without a prototype: the keys come from someone else's page.
      const object: Record<string, unknown> = Object.create(null)
      done.set(place, object)
      for (const [key, part] of Object.entries(value)) {
        const name = values[Number(key.slice(1))]
        if (key.startsWith('_') && typeof name === 'string') object[name] = at(part, depth + 1)
      }
      return object
    }
    return value
  }
  return at(0, 0)
}

function bolPicture(assets: unknown, base: string): string | null {
  const renditions = field(Array.isArray(assets) ? assets[0] : null, 'renditions')
  if (!Array.isArray(renditions)) return null
  let widest: { url: URL, width: number } | null = null
  for (const rendition of renditions.slice(0, 20)) {
    const url = asLink(field(rendition, 'url'), base)
    const width = field(rendition, 'width')
    if (!url || url.protocol !== 'https:' || !/(^|\.)s-bol\.com$/.test(url.hostname)) continue
    if (!widest || (typeof width === 'number' && width > widest.width)) widest = { url, width: typeof width === 'number' ? width : 0 }
  }
  return widest ? widest.url.href : null
}

function bolWishlist(wishlist: unknown, base: string): ShopPage | null {
  const edges = field(wishlist, 'items', 'edges')
  if (!Array.isArray(edges)) return null
  const items: ImportItem[] = []
  for (const edge of edges) {
    const product = field(edge, 'node', 'product')
    const title = asTitle(field(product, 'title'))
    const url = asLink(field(product, 'url'), base)
    const image = bolPicture(field(product, 'assets'), base)
    if (title && url) items.push(image ? { title, url: url.href, image } : { title, url: url.href })
  }
  const total = field(wishlist, 'productsTotal')
  const cursor = field(wishlist, 'items', 'pageInfo', 'endCursor')
  return {
    items,
    total: typeof total === 'number' && Number.isInteger(total) && total >= 0 ? total : null,
    next: field(wishlist, 'items', 'pageInfo', 'hasNextPage') === true && typeof cursor === 'string' && cursor ? cursor : null,
  }
}

export function bolList(html: string, base: string): ShopPage | null {
  const values = routerData(html)
  return values ? bolWishlist(field(unflattened(values), 'loaderData', 'routes/wishlist-public', 'wishlist'), base) : null
}

/** bol.com gives a query a new id when it changes; the API then refuses this one and an import keeps what the page held. */
const BOL_MORE = 'sha256:28883ddc8b69a9033fa05f34ce7860d63e91cc1492760a6fe7b919f46921032c'
const BOL_PAGE_SIZE = 24

export function bolMoreRequest(id: string, cursor: string): string {
  return JSON.stringify({ documentId: BOL_MORE, variables: { wishlistId: id, numberOfProducts: BOL_PAGE_SIZE, cursor } })
}

export function bolMore(json: string, base: string): ShopPage | null {
  let answer: unknown
  try {
    answer = JSON.parse(json)
  }
  catch {
    return null
  }
  const search = (value: unknown, depth: number): ShopPage | null => {
    if (!value || typeof value !== 'object' || depth > 4) return null
    const page = bolWishlist(value, base)
    if (page) return page
    for (const part of Object.values(value).slice(0, 50)) {
      const found = search(part, depth + 1)
      if (found) return found
    }
    return null
  }
  return search(field(answer, 'data'), 0)
}

function amazonProduct(href: unknown, base: string): string | null {
  const url = asLink(href, base)
  if (!url) return null
  const product = /\/dp\/([A-Z0-9]{10})(?:\/|$)/.exec(url.pathname)
  return product ? `${url.origin}/dp/${product[1]}` : `${url.origin}${url.pathname}`
}

/** Amazon sizes a picture by the code before its extension. */
function amazonListPicture(src: unknown, base: string): string | null {
  const url = asLink(src, base)
  if (!url || !/(^|\.)media-amazon\.com$/.test(url.hostname) || !url.pathname.startsWith('/images/I/')) return null
  return url.href.replace(/\._[^./]+_\.(jpe?g|png|webp)$/i, '._SL500_.$1')
}

export function amazonList(html: string, base: string): ShopPage {
  const markup = ownMarkup(html)
  const pictures = new Map<string, string>()
  const items: ImportItem[] = []
  let picturing: string | null = null
  let more: string | undefined
  const tag = /<(a|div|img|input)(?=[\s/>])/gi
  for (let match = tag.exec(markup); match; match = tag.exec(markup)) {
    const parsed = attributesAt(markup, tag.lastIndex)
    if (!parsed) break
    tag.lastIndex = parsed.end
    const { attributes } = parsed
    const id = attributes.get('id') ?? ''
    switch (match[1]!.toLowerCase()) {
      case 'div':
        if (id.startsWith('itemImage_')) picturing = id.slice('itemImage_'.length)
        break
      case 'img': {
        const picture = picturing && !pictures.has(picturing) ? amazonListPicture(attributes.get('src'), base) : null
        if (picture) pictures.set(picturing!, picture)
        break
      }
      case 'a': {
        if (!id.startsWith('itemName_')) break
        const title = asTitle(attributes.get('title'))
        const url = amazonProduct(attributes.get('href'), base)
        const image = pictures.get(id.slice('itemName_'.length))
        if (title && url) items.push(image ? { title, url, image } : { title, url })
        break
      }
      case 'input':
        if (attributes.get('name') === 'showMoreUrl') more ??= attributes.get('value')
    }
  }
  const ended = /\bid\s*=\s*["']?endOfListMarker\b/i.test(markup)
  const next = ended ? null : asLink(more, base)
  // Only Amazon's own next page, on the site the list is at.
  return { items, total: null, next: next && next.host === new URL(base).host && next.pathname.startsWith('/hz/wishlist/') ? next.href : null }
}

function amazonTitle(html: string): string | null {
  const markup = ownMarkup(html)
  const tag = /<span(?=[\s/>])/gi
  for (let match = tag.exec(markup); match; match = tag.exec(markup)) {
    const parsed = attributesAt(markup, tag.lastIndex)
    if (!parsed) break
    tag.lastIndex = parsed.end
    if (parsed.attributes.get('id') !== 'productTitle') continue
    const end = markup.indexOf('<', parsed.end)
    return asTitle(decodeEntities(markup.slice(parsed.end, end < 0 ? undefined : end)))
  }
  return null
}

function productName(html: string): string | null {
  for (const product of productsIn(html)) {
    const name = field(product, 'name')
    const title = typeof name === 'string' ? asTitle(decodeEntities(name)) : null
    if (title) return title
  }
  return null
}

export function pageTitle(html: string): string | null {
  const product = productName(html)
  if (product) return product
  const markup = ownMarkup(html)
  const found = new Map<string, string>()
  const tag = /<meta(?=[\s/>])/gi
  for (let match = tag.exec(markup); match; match = tag.exec(markup)) {
    const parsed = attributesAt(markup, tag.lastIndex)
    if (!parsed) break
    tag.lastIndex = parsed.end
    const name = (parsed.attributes.get('property') ?? parsed.attributes.get('name'))?.trim().toLowerCase()
    const value = parsed.attributes.get('content')
    if (name && value !== undefined && !found.has(name)) found.set(name, value)
  }
  const title = /<title(?=[\s/>])[^>]*>([^<]*)/i.exec(markup)
  return asTitle(found.get('og:title')) ?? asTitle(found.get('twitter:title')) ?? asTitle(title ? decodeEntities(title[1]!) : null)
}

export interface ImportOptions extends Partial<FetchOptions> {
  perFetchMs?: number
  recognise?: (link: URL) => ShopList | null
  bol?: BolReader | null
}

const IMPORT_MS = 25_000
const IMPORT_PAGE_BYTES = 2 * 1024 * 1024
const PER_FETCH_MS = 8000
const MORE_PAGES = 12
const AT_ONCE = 4

interface ListRead { items: ImportItem[], total: number | null, complete: boolean }

async function readList(list: ShopList, fetching: Fetching, perFetchMs: number): Promise<ListRead | null> {
  const fetched = await guardedGet(list.page, undefined, 'page', sooner(fetching, perFetchMs))
  const base = fetched.url.href
  const html = fetched.data.toString('utf8')
  const first = list.shop === 'bol' ? bolList(html, base) : amazonList(html, base)
  if (!first?.items.length) return null
  const items = [...first.items]
  let next = first.next
  for (let pages = 0; next && items.length < IMPORT_MAX && pages < MORE_PAGES; pages++) {
    let more: ShopPage | null = null
    try {
      if (list.shop === 'bol') {
        const answer = await guardedGet(list.api, undefined, 'json', sooner(fetching, perFetchMs), bolMoreRequest(list.id, next))
        more = bolMore(answer.data.toString('utf8'), base)
      }
      else {
        const answer = await guardedGet(next, undefined, 'page', sooner(fetching, perFetchMs))
        more = amazonList(answer.data.toString('utf8'), answer.url.href)
      }
    }
    catch {}
    // A page that brings nothing new, or leads back to itself, would be asked for again and again.
    if (!more?.items.length || more.next === next) break
    items.push(...more.items)
    next = more.next
  }
  return { items: items.slice(0, IMPORT_MAX), total: first.total, complete: next === null && items.length <= IMPORT_MAX }
}

function amazonOwnPicture(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null
  try {
    const url = new URL(value.trim())
    return url.protocol === 'https:' && /(^|\.)(media-amazon|ssl-images-amazon)\.com$/.test(url.hostname) ? url.href : null
  }
  catch {
    return null
  }
}

export function amazonPicture(html: string): string | null {
  const markup = ownMarkup(html)
  const tag = /<img(?=[\s/>])/gi
  for (let match = tag.exec(markup); match; match = tag.exec(markup)) {
    const parsed = attributesAt(markup, tag.lastIndex)
    if (!parsed) break
    tag.lastIndex = parsed.end
    if (parsed.attributes.get('id') !== 'landingImage') continue
    const large = amazonOwnPicture(parsed.attributes.get('data-old-hires'))
    if (large) return large
    let widest: { url: string, width: number } | null = null
    try {
      const sizes: unknown = JSON.parse(parsed.attributes.get('data-a-dynamic-image') ?? '')
      for (const [address, size] of Object.entries(sizes && typeof sizes === 'object' ? sizes : {})) {
        const url = amazonOwnPicture(address)
        const width = Array.isArray(size) && typeof size[0] === 'number' ? size[0] : 0
        if (url && (!widest || width > widest.width)) widest = { url, width }
      }
    }
    catch {}
    return widest?.url ?? amazonOwnPicture(parsed.attributes.get('src'))
  }
  return null
}

const AMAZON_CURRENCY: Record<string, { currency: string, sign: string }> = {
  'nl': { currency: 'EUR', sign: '€' }, 'com.be': { currency: 'EUR', sign: '€' }, 'de': { currency: 'EUR', sign: '€' },
  'fr': { currency: 'EUR', sign: '€' }, 'es': { currency: 'EUR', sign: '€' }, 'it': { currency: 'EUR', sign: '€' },
  'co.uk': { currency: 'GBP', sign: '£' }, 'com': { currency: 'USD', sign: '$' },
}

/** Only when the amount carries the sign of that shop's currency: amazon.com shows some visitors another currency. */
export function amazonPrice(html: string, host: string): Price | null {
  const shop = AMAZON_CURRENCY[AMAZON_HOST.exec(host.toLowerCase())?.[1] ?? '']
  if (!shop) return null
  const found = /class="[^"]{0,200}\bapex-pricetopay-value\b[^"]{0,200}"[^>]{0,400}>\s*<span[^>]{0,200}\bclass="a-offscreen"[^>]{0,200}>([^<]{1,40})</.exec(ownMarkup(html))
  // The signs by name too: the entities a page's text is decoded from don't include them.
  const text = found && decodeEntities(found[1]!.replace(/&euro;/gi, '€').replace(/&pound;/gi, '£').replace(/&dollar;/gi, '$').replace(/&nbsp;/gi, ' ')).replace(/\u00A0/g, ' ').trim()
  if (!text || !text.includes(shop.sign)) return null
  const cents = priceCents(text, shop.currency)
  return cents === null || cents <= 0 ? null : { cents, currency: shop.currency }
}

export function productPrice(html: string, host: string): Price | null {
  return pagePrice(html) ?? amazonPrice(html, host)
}

export function productCover(html: string, address: URL): string | null {
  return coverAddress(html, address.href) ?? (AMAZON_HOST.test(address.hostname) ? amazonPicture(html) : null)
}

export function productTitle(html: string, host: string): string | null {
  return (AMAZON_HOST.test(host) ? amazonTitle(html) : null) ?? pageTitle(html)
}

async function readProduct(link: string, fetching: Fetching, bol?: BolReader | null): Promise<ImportItem | null> {
  // bol.com turns the server away from the pages of its products; its API answers for them, when the site has keys for it.
  const product = bolProductOf(new URL(link))
  const reader = product && (bol === undefined ? siteBolReader() : bol)
  if (product && reader) {
    const found = await reader(product, fetching.signal).catch(() => null)
    if (found?.title) return { title: found.title, url: link, ...(found.image ? { image: found.image } : {}), ...(found.price ? { price: found.price } : {}) }
  }
  const page = await guardedGet(link, undefined, 'page', fetching)
  const html = page.data.toString('utf8')
  const title = productTitle(html, page.url.hostname)
  if (!title) return null
  const price = productPrice(html, page.url.hostname)
  const image = AMAZON_HOST.test(page.url.hostname) ? amazonPicture(html) : null
  return { title, url: link, ...(image ? { image } : {}), ...(price ? { price } : {}) }
}

export async function readImport(text: string, options: ImportOptions = {}): Promise<ImportRead> {
  const { recognise = shopListOf, perFetchMs = PER_FETCH_MS, bol, ...fetch } = options
  const links = linksIn(text)
  const read: ({ items: ImportItem[], list?: ListRead } | null)[] = links.map(() => null)
  if (links.length) {
    const settings = { timeoutMs: IMPORT_MS, maxPageBytes: IMPORT_PAGE_BYTES, ...fetch, policy: remembering(fetch.policy ?? strictPolicy) }
    await withinTime(settings, async (fetching) => {
      const products: number[] = []
      // The lists first and one at a time: each is several requests to one shop.
      for (const [at, link] of links.entries()) {
        const list = recognise(new URL(link))
        if (!list) {
          products.push(at)
          continue
        }
        const found = await readList(list, fetching, perFetchMs).catch(() => null)
        if (found) read[at] = { items: found.items, list: found }
      }
      let next = 0
      const worker = async () => {
        while (next < products.length) {
          const at = products[next++]!
          const item = await readProduct(links[at]!, sooner(fetching, perFetchMs), bol).catch(() => null)
          if (item) read[at] = { items: [item] }
        }
      }
      await Promise.all(Array.from({ length: AT_ONCE }, worker))
    }).catch(() => {})
  }

  const items: ImportItem[] = []
  const unread: string[] = []
  const seen = new Set<string>()
  let short: ImportRead['short'] = null
  links.forEach((link, at) => {
    const found = read[at]
    if (!found) return void unread.push(link)
    let kept = 0
    for (const item of found.items) {
      if (seen.has(item.url)) continue
      if (items.length === IMPORT_MAX) break
      seen.add(item.url)
      items.push(item)
      kept++
    }
    if (found.list && (!found.list.complete || items.length === IMPORT_MAX && kept < found.items.length)) {
      short = { read: (short?.read ?? 0) + kept, total: short && short.total === null ? null : found.list.total === null ? null : (short?.total ?? 0) + found.list.total }
    }
  })
  return { items, unread, short }
}

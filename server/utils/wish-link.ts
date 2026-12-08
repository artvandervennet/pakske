import type { PublicWish } from '../../shared/schemas/list'
import type { Price } from '../../shared/utils/price'
import type { Db } from '../db/client'
import { setWishPrice, setWishTitle } from '../domain/wishes'
import { type BolReader, bolProductOf, siteBolReader } from './bol-product'
import { type Cover, type FetchOptions, type Fetching, guardedGet, pictureAt, withinTime } from './guarded-fetch'
import { atLatest, COVER_BUDGET_MS, COVER_FETCHES, COVER_WINDOW_MS, keepCover } from './link-cover'
import { countHit, isLimited } from './rate-limit'
import { productCover, productPrice, productTitle } from './shop-import'

export interface LinkWant { cover: boolean, price: boolean, title?: boolean }

export interface LinkRead { cover: Cover | null, price: Price | null, title?: string | null }

const PRICED_PAGE_BYTES = 2 * 1024 * 1024

export async function loadLink(address: string, want: LinkWant, options: LinkOptions = {}): Promise<LinkRead> {
  return withinTime({ ...(want.price ? { maxPageBytes: PRICED_PAGE_BYTES } : {}), ...options }, async (fetching) => {
    const bol = await bolLink(address, want, options.bol, fetching)
    if (bol) return bol
    const page = await guardedGet(address, undefined, 'page', fetching)
    const html = page.data.toString('utf8')
    const price = want.price ? productPrice(html, page.url.hostname) : null
    const named = want.cover ? productCover(html, page.url) : null
    const cover = named ? await pictureAt(named, fetching).catch(() => null) : null
    return want.title ? { cover, price, title: productTitle(html, page.url.hostname) } : { cover, price }
  })
}

export type LinkOptions = Partial<FetchOptions> & { bol?: BolReader | null }

async function bolLink(address: string, want: LinkWant, reader: BolReader | null | undefined, fetching: Fetching): Promise<LinkRead | null> {
  const link = bolProductOf(new URL(address))
  const read = link && (reader === undefined ? siteBolReader() : reader)
  if (!link || !read) return null
  const product = await read(link, fetching.signal).catch(() => null)
  if (!product) return null
  const cover = want.cover && product.image ? await pictureAt(product.image, fetching).catch(() => null) : null
  const price = want.price ? product.price : null
  return want.title ? { cover, price, title: product.title } : { cover, price }
}

export async function fetchLink(address: string, want: LinkWant, options: LinkOptions = {}): Promise<LinkRead> {
  return loadLink(address, want, options).catch(() => ({ cover: null, price: null }))
}

export async function refreshLink(
  db: Db,
  userId: number,
  token: string,
  wishId: number,
  address: string,
  want: LinkWant,
  fetcher: (address: string, want: LinkWant) => Promise<LinkRead> = fetchLink,
  budgetMs = COVER_BUDGET_MS,
): Promise<PublicWish | null> {
  if (!want.cover && !want.price && !want.title) return null
  const key = `cover:${userId}`
  if (isLimited(key, COVER_FETCHES)) return null
  countHit(key, COVER_WINDOW_MS)

  const step = async (): Promise<PublicWish | null> => {
    const read = await fetcher(address, want)
    let wish: PublicWish | null = null
    if (want.title && read.title) {
      try {
        wish = setWishTitle(db, userId, token, wishId, address, read.title)
      }
      catch {}
    }
    if (want.price && read.price) {
      try {
        wish = setWishPrice(db, userId, token, wishId, address, read.price) ?? wish
      }
      catch {}
    }
    // The cover is saved last, so its answer is the wish with the price on it too.
    if (want.cover && read.cover) wish = await keepCover(db, userId, token, wishId, address, read.cover) ?? wish
    return wish
  }
  return atLatest(step().catch(() => null), budgetMs)
}

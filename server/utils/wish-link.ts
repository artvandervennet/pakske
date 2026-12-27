import type { Idea, PublicWish } from '../../shared/schemas/list'
import type { Price } from '../../shared/utils/price'
import type { Db } from '../db/client'
import { setIdeaCover, setIdeaPrice, setIdeaTitle } from '../domain/ideas'
import { setWishPrice, setWishTitle } from '../domain/wishes'
import { type BolReader, bolProductOf, siteBolReader } from './bol-product'
import { type Cover, type FetchOptions, type Fetching, guardedGet, pictureAt, withinTime } from './guarded-fetch'
import { atLatest, COVER_BUDGET_MS, COVER_FETCHES, COVER_WINDOW_MS, keepCover, saveCover } from './link-cover'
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

/** Where what a link says is kept: each answers with the row as it is now, or null when it kept nothing. */
export interface LinkKeeper<Row> {
  title: (title: string) => Row | null
  price: (price: Price) => Row | null
  cover: (cover: Cover) => Promise<Row | null>
}

type LinkFetcher = (address: string, want: LinkWant) => Promise<LinkRead>

export function refreshLink(
  db: Db,
  userId: number,
  token: string,
  wishId: number,
  address: string,
  want: LinkWant,
  fetcher: LinkFetcher = fetchLink,
  budgetMs = COVER_BUDGET_MS,
): Promise<PublicWish | null> {
  return keepLink(userId, address, want, {
    title: title => setWishTitle(db, userId, token, wishId, address, title),
    price: price => setWishPrice(db, userId, token, wishId, address, price),
    cover: cover => keepCover(db, userId, token, wishId, address, cover),
  }, fetcher, budgetMs)
}

export function refreshIdeaLink(
  db: Db,
  userId: number,
  token: string,
  ideaId: number,
  address: string,
  want: LinkWant,
  fetcher: LinkFetcher = fetchLink,
  budgetMs = COVER_BUDGET_MS,
): Promise<Idea | null> {
  return keepLink(userId, address, want, {
    title: title => setIdeaTitle(db, userId, token, ideaId, address, title),
    price: price => setIdeaPrice(db, userId, token, ideaId, address, price),
    cover: cover => saveCover(cover, (name) => {
      const { idea, unused } = setIdeaCover(db, userId, token, ideaId, address, name)
      return { row: idea, unused }
    }),
  }, fetcher, budgetMs)
}

async function keepLink<Row>(userId: number, address: string, want: LinkWant, keep: LinkKeeper<Row>, fetcher: LinkFetcher, budgetMs: number): Promise<Row | null> {
  if (!want.cover && !want.price && !want.title) return null
  const key = `cover:${userId}`
  if (isLimited(key, COVER_FETCHES)) return null
  countHit(key, COVER_WINDOW_MS)

  const step = async (): Promise<Row | null> => {
    const read = await fetcher(address, want)
    let row: Row | null = null
    if (want.title && read.title) {
      try {
        row = keep.title(read.title)
      }
      catch {}
    }
    if (want.price && read.price) {
      try {
        row = keep.price(read.price) ?? row
      }
      catch {}
    }
    // The cover is saved last, so its answer is the row with the price on it too.
    if (want.cover && read.cover) row = await keep.cover(read.cover) ?? row
    return row
  }
  return atLatest(step().catch(() => null), budgetMs)
}

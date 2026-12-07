import type { PublicWish } from '../../shared/schemas/list'
import type { Price } from '../../shared/utils/price'
import type { Db } from '../db/client'
import { setWishPrice, setWishTitle } from '../domain/wishes'
import { type Cover, type FetchOptions, guardedGet, pictureAt, withinTime } from './guarded-fetch'
import { atLatest, COVER_BUDGET_MS, COVER_FETCHES, COVER_WINDOW_MS, coverAddress, keepCover } from './link-cover'
import { pagePrice } from './link-price'
import { countHit, isLimited } from './rate-limit'
import { productTitle } from './shop-import'

// What the first link of a wish gives it: the picture its page names as its cover, what the
// page says its product costs, and, for a wish that was added as a link alone, the product's
// name. The page is fetched once for all of it, so a shop is asked once and a link counts once
// against what an account may have fetched.

/**
 * What a wish still needs of its link: a cover only without a photo of its owner's, a price only
 * without a typed one, a title only when it was added under its shop's name.
 */
export interface LinkWant { cover: boolean, price: boolean, title?: boolean }

/** `title` is there only when one was asked for. */
export interface LinkRead { cover: Cover | null, price: Price | null, title?: string | null }

/** A price sits in the page's data, which shops put in the body: further on than the head a cover is named in. */
const PRICED_PAGE_BYTES = 2 * 1024 * 1024

/**
 * What the page at `address` gives of what is wanted. The picture is fetched only when a cover
 * is wanted, and a picture that can't be had leaves the price standing. Throws a `FetchError`
 * with the reason when the page itself can't be had. The site uses `fetchLink`, which keeps the
 * reason to itself.
 */
export async function loadLink(address: string, want: LinkWant, options: Partial<FetchOptions> = {}): Promise<LinkRead> {
  return withinTime({ ...(want.price ? { maxPageBytes: PRICED_PAGE_BYTES } : {}), ...options }, async (fetching) => {
    const page = await guardedGet(address, undefined, 'page', fetching)
    const html = page.data.toString('utf8')
    const price = want.price ? pagePrice(html) : null
    const named = want.cover ? coverAddress(html, page.url.href) : null
    const cover = named ? await pictureAt(named, fetching).catch(() => null) : null
    return want.title ? { cover, price, title: productTitle(html, page.url.hostname) } : { cover, price }
  })
}

/** What the page at `address` gives, with nothing where there is nothing to be had, whatever the reason. Never throws. */
export async function fetchLink(address: string, want: LinkWant, options: Partial<FetchOptions> = {}): Promise<LinkRead> {
  return loadLink(address, want, options).catch(() => ({ cover: null, price: null }))
}

/**
 * Fetches the page of `address`, the wish's first link, and puts what it gives on the wish: its
 * cover as the picture, its price as the price, its product's name as the title, each only when
 * wanted. Answers with the wish as
 * it is then, or with null when nothing changed: nothing found, too many fetches by this account
 * lately, or the wish moved on meanwhile. It never throws and never says why, and it answers
 * within `budgetMs` whatever the shop does; what still comes in after that is kept for the next
 * time the list is opened.
 */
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
      catch { /* the wish is gone or no longer theirs */ }
    }
    if (want.price && read.price) {
      try {
        wish = setWishPrice(db, userId, token, wishId, address, read.price) ?? wish
      }
      catch { /* the wish is gone or no longer theirs */ }
    }
    // The cover is saved last, so its answer is the wish with the price on it too.
    if (want.cover && read.cover) wish = await keepCover(db, userId, token, wishId, address, read.cover) ?? wish
    return wish
  }
  return atLatest(step().catch(() => null), budgetMs)
}

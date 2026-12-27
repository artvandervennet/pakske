import type { WishPatchInput } from '../../shared/schemas/input'
import type { wishes } from '../db/schema'

/** What a wish and an idea both have of a link: the links, and the photo and price that can come from the first. */
export type LinkedFields = Pick<typeof wishes.$inferSelect, 'urls' | 'imageFile' | 'imageFromLink' | 'priceCents' | 'priceCurrency' | 'priceFromLink'>

/** The links. A wish from before it could have several may hold no list at all. */
export const linksOf = (row: Pick<LinkedFields, 'urls'>): string[] => row.urls ?? []

export const hasOwnPhoto = (row: LinkedFields): boolean => row.imageFile !== null && !row.imageFromLink

export const NO_PRICE = { priceCents: null, priceCurrency: null, priceFromLink: false } as const

const hasTypedPrice = (row: LinkedFields): boolean => row.priceCents !== null && !row.priceFromLink

/**
 * The columns an edit sets, and what the first link is to be read again for. A photo or price
 * that came from the first link goes when that link does; one someone chose themselves stays.
 */
export function editOf<Change extends Partial<WishPatchInput>>(current: LinkedFields, change: Change) {
  const { price, ...given } = Object.fromEntries(Object.entries(change).filter(([, value]) => value !== undefined)) as Change
  const first = given.urls === undefined ? linksOf(current)[0] ?? null : given.urls[0] ?? null
  const firstChanged = first !== (linksOf(current)[0] ?? null)
  const dropCover = firstChanged && current.imageFromLink
  const typed = price === undefined ? hasTypedPrice(current) : price !== null
  return {
    set: {
      ...given,
      ...(dropCover ? { imageFile: null, imageFromLink: false } : {}),
      ...(firstChanged && current.priceFromLink ? NO_PRICE : {}),
      ...(price === undefined ? {} : price === null ? NO_PRICE : { priceCents: price.cents, priceCurrency: price.currency, priceFromLink: false }),
    },
    dropCover,
    coverOf: firstChanged && !hasOwnPhoto(current) ? first : null,
    priceOf: !typed && (firstChanged || (price === null && hasTypedPrice(current))) ? first : null,
  }
}

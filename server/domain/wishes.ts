import { and, eq } from 'drizzle-orm'
import type { WishInput, WishPatchInput } from '../../shared/schemas/input'
import type { PublicWish } from '../../shared/schemas/list'
import type { Price } from '../../shared/utils/price'
import { hostOf } from '../../shared/utils/wish-line'
import type { Db } from '../db/client'
import { listWishes, wishes } from '../db/schema'
import { DomainError } from './errors'
import { ownedListId } from './lists'
import { assertRoom, ownedWishOnList, putOnList, takeOffList, wishOnList } from './placement'
import { livePublicWishes, toPublicWish } from './public-wishes'
import { orderSections, sectionsOf } from './sections'
import { recordChanges, unusedImages } from './undo'

// What an owner does with the wishes on their list. Nothing here reads what buyers did, so no
// answer can depend on it: a delete or a lower amount goes through the same way in every case.

// It lives in placement.ts, next to the other ownership rules, so undo.ts can use it too.
export { ownedWishOnList }

/**
 * A new wish at the bottom of the list, or of the group `sectionId` when that is given. A group
 * that is gone meanwhile, or isn't this list's, means none, so the wish is added all the same.
 */
export function addWish(db: Db, userId: number, token: string, { section: _section, titleFromLink: _named, ...input }: WishInput, sectionId?: number): PublicWish {
  return db.transaction((tx) => {
    const listId = ownedListId(tx, userId, token)
    assertRoom(tx, listId)
    const wish = tx.insert(wishes).values(input).returning().get()
    putOnList(tx, listId, wish.id, { sectionId })
    return toPublicWish(wish)
  }, { behavior: 'immediate' })
}

/**
 * Puts several new wishes on a list at once, each with its one link and the price its page gave,
 * in the order given: an import from a shop. All of them or none, so a list that has room for some gets none and says so.
 */
export function addWishes(db: Db, userId: number, token: string, items: readonly { title: string, url: string, price?: Price }[]): PublicWish[] {
  return db.transaction((tx) => {
    const listId = ownedListId(tx, userId, token)
    assertRoom(tx, listId, items.length)
    return items.map((item) => {
      // A price that came along is what the shop's page said: the link's, not one an owner typed.
      const price = item.price ? { priceCents: item.price.cents, priceCurrency: item.price.currency, priceFromLink: true } : NO_PRICE
      const wish = tx.insert(wishes).values({ title: item.title, urls: [item.url], ...price }).returning().get()
      putOnList(tx, listId, wish.id)
      return toPublicWish(wish)
    })
  }, { behavior: 'immediate' })
}

/** The wish's links. A wish from before it could have several may hold no list at all. */
const linksOf = (wish: typeof wishes.$inferSelect): string[] => wish.urls ?? []

/** Whether the wish's picture is a photo its owner put up, which no link ever replaces or removes. */
const hasOwnPhoto = (wish: typeof wishes.$inferSelect): boolean => wish.imageFile !== null && !wish.imageFromLink

/** A wish without a price, as its columns hold that. */
const NO_PRICE = { priceCents: null, priceCurrency: null, priceFromLink: false } as const

/** Whether the wish's price is one an owner typed, which no link ever replaces or removes. */
const hasTypedPrice = (wish: typeof wishes.$inferSelect): boolean => wish.priceCents !== null && !wish.priceFromLink

/**
 * Changes the fields that are given and leaves the others as they are.
 *
 * A picture that is the cover of the first link goes when that link changes or goes, in the same
 * step, so a wish never shows one shop's picture beside another shop's link. `coverOf` is then
 * the new first link, for the caller to fetch its cover: only when the first link changed and
 * the wish has no photo of its owner's. `unused` are the files nothing points at any more.
 *
 * A price goes the same way. One that came from the first link goes with that link; one an owner
 * typed stays whatever the links do. `priceOf` is the first link, for the caller to fetch its
 * price: when the first link changed and the wish holds no typed price, and when an owner took
 * a typed price off. Taking off the link's own price asks for nothing: the owner didn't want it.
 */
export function updateWish(db: Db, userId: number, token: string, wishId: number, change: WishPatchInput): { wish: PublicWish, unused: string[], coverOf: string | null, priceOf: string | null } {
  const { price, ...given } = Object.fromEntries(Object.entries(change).filter(([, value]) => value !== undefined)) as WishPatchInput
  return db.transaction((tx) => {
    const current = ownedWishOnList(tx, userId, token, wishId)
    const first = given.urls === undefined ? linksOf(current)[0] ?? null : given.urls[0] ?? null
    const firstChanged = first !== (linksOf(current)[0] ?? null)
    const dropCover = firstChanged && current.imageFromLink
    const typed = price === undefined ? hasTypedPrice(current) : price !== null
    const set = {
      ...given,
      ...(dropCover ? { imageFile: null, imageFromLink: false } : {}),
      ...(firstChanged && current.priceFromLink ? NO_PRICE : {}),
      ...(price === undefined ? {} : price === null ? NO_PRICE : { priceCents: price.cents, priceCurrency: price.currency, priceFromLink: false }),
    }
    const forgotten = recordChanges(tx, wishId, userId, current, set)
    const wish = tx.update(wishes).set({ ...set, updatedAt: new Date() }).where(eq(wishes.id, wishId)).returning().get()
    return {
      wish: toPublicWish(wish),
      unused: unusedImages(tx, [...(dropCover ? [current.imageFile] : []), ...forgotten]),
      coverOf: firstChanged && !hasOwnPhoto(current) ? first : null,
      priceOf: !typed && (firstChanged || (price === null && hasTypedPrice(current))) ? first : null,
    }
  }, { behavior: 'immediate' })
}

/**
 * Takes the wish off this list of the person's own. It is deleted only when no other list shows
 * it; a joint wish stays on the other lists. The row and its image stay, in every case.
 *
 * Whoever bought it keeps seeing it on this list for a while, marked as taken off. With
 * `clearForBuyers` they don't: it is gone for everyone at once.
 */
export function deleteWish(db: Db, userId: number, token: string, wishId: number, options: DeleteOptions = {}): void {
  db.transaction((tx) => {
    ownedListId(tx, userId, token)
    if (!wishOnList(tx, token, wishId).live) throw new DomainError('not_found')
    takeOff(tx, userId, token, [wishId], options)
  }, { behavior: 'immediate' })
}

export interface DeleteOptions {
  /** Gone at once for whoever bought it too, where they would otherwise keep seeing it for a while. */
  clearForBuyers?: boolean
}

/**
 * Takes several wishes off this list of the person's own, each the way `deleteWish` does. A wish
 * that is no longer on the list, because a co-owner took it off meanwhile, is skipped rather than
 * failing the others.
 */
export function deleteWishes(db: Db, userId: number, token: string, wishIds: number[], options: DeleteOptions = {}): void {
  db.transaction(tx => takeOff(tx, userId, token, wishIds, options), { behavior: 'immediate' })
}

function takeOff(db: Db, userId: number, token: string, wishIds: number[], options: DeleteOptions): void {
  const listId = ownedListId(db, userId, token)
  const live = new Set(liveIdsInOrder(db, listId))
  for (const wishId of wishIds) {
    if (live.has(wishId)) takeOffList(db, listId, wishId, options.clearForBuyers)
  }
}

/**
 * Lays the list out as given: `wishIds` are the wishes without a group, in order, and `sections`
 * the groups in order, each with its wishes in order. The wishes on the list that aren't given
 * keep their group and their order, after the given ones in it, so a wish a co-owner added
 * meanwhile isn't lost; groups that aren't given keep their order after the given ones. Ids that
 * are not on the list now are ignored, and so is a group that isn't this list's, together with
 * the wishes sent into it: those keep what they had.
 */
export function reorderWishes(db: Db, userId: number, token: string, layout: { wishIds: number[], sections?: { id: number, wishIds: number[] }[] }): void {
  db.transaction((tx) => {
    const listId = ownedListId(tx, userId, token)
    const current = livePublicWishes(tx, listId)
    const live = new Set(current.map(({ wish }) => wish.id))
    const listSectionIds = new Set(sectionsOf(tx, listId).map(section => section.id))
    const sections = (layout.sections ?? []).filter(section => listSectionIds.has(section.id))

    // Where each wish goes: the group it was given, or for a wish left out, the one it is in.
    const bySection = new Map<number | null, number[]>()
    const placed = new Map<number, number | null>()
    const place = (wishIds: number[], sectionId: number | null) => {
      const inSection = bySection.get(sectionId) ?? []
      bySection.set(sectionId, inSection)
      for (const wishId of wishIds) {
        if (!live.has(wishId) || placed.has(wishId)) continue
        placed.set(wishId, sectionId)
        inSection.push(wishId)
      }
    }
    place(layout.wishIds, null)
    for (const section of sections) place(section.wishIds, section.id)
    const given = new Set(placed.keys())
    for (const { wish, section } of current) place([wish.id], section)

    orderSections(tx, listId, sections.map(section => section.id))
    const order = [null, ...sectionsOf(tx, listId).map(section => section.id)].flatMap(id => bySection.get(id) ?? [])
    order.forEach((wishId, position) => {
      const set = given.has(wishId) ? { position, sectionId: placed.get(wishId) ?? null } : { position }
      tx.update(listWishes).set(set)
        .where(and(eq(listWishes.listId, listId), eq(listWishes.wishId, wishId))).run()
    })
  }, { behavior: 'immediate' })
}

/** The ids of the wishes on the list now, in the list's order. */
function liveIdsInOrder(db: Db, listId: number): number[] {
  return livePublicWishes(db, listId).map(({ wish }) => wish.id)
}

/**
 * Sets or clears the photo an owner put up themselves; it replaces a link's cover too. Returns
 * the files nothing points at any more, so the caller can remove them from disk: the one
 * replaced, unless a copy or an undo still needs it, and any earlier picture a link stopped
 * remembering. `coverOf` is the first link when an own photo was removed, for the caller to
 * fetch its cover again. Removing a cover asks for nothing: the owner didn't want that picture.
 */
export function setWishImage(db: Db, userId: number, token: string, wishId: number, imageFile: string | null): { unused: string[], coverOf: string | null } {
  return db.transaction((tx) => {
    const current = ownedWishOnList(tx, userId, token, wishId)
    const forgotten = recordChanges(tx, wishId, userId, current, { imageFile, imageFromLink: false })
    tx.update(wishes).set({ imageFile, imageFromLink: false, updatedAt: new Date() }).where(eq(wishes.id, wishId)).run()
    return {
      unused: unusedImages(tx, [current.imageFile, ...forgotten]),
      coverOf: imageFile === null && hasOwnPhoto(current) ? linksOf(current)[0] ?? null : null,
    }
  }, { behavior: 'immediate' })
}

/**
 * Makes the cover that was fetched for `address` the wish's picture. The fetch took a while, so
 * the wish may have moved on: when `address` is no longer its first link, or its owner put up a
 * photo meanwhile, nothing changes, `wish` is null and the new file is among `unused`. Otherwise
 * `unused` holds the cover it replaced, like `setWishImage`.
 */
export function setWishCover(db: Db, userId: number, token: string, wishId: number, address: string, imageFile: string): { wish: PublicWish | null, unused: string[] } {
  return db.transaction((tx) => {
    const current = ownedWishOnList(tx, userId, token, wishId)
    if (linksOf(current)[0] !== address || hasOwnPhoto(current)) return { wish: null, unused: unusedImages(tx, [imageFile]) }
    const forgotten = recordChanges(tx, wishId, userId, current, { imageFile, imageFromLink: true })
    const wish = tx.update(wishes).set({ imageFile, imageFromLink: true, updatedAt: new Date() }).where(eq(wishes.id, wishId)).returning().get()
    return { wish: toPublicWish(wish), unused: unusedImages(tx, [current.imageFile, ...forgotten]) }
  }, { behavior: 'immediate' })
}

/**
 * Gives a wish the name the page of `address` has for its product. Only a wish that still goes
 * by the shop's name it was added under, with `address` still its first link: a title its owner
 * typed, then or meanwhile, is never replaced. Null when nothing changed.
 */
export function setWishTitle(db: Db, userId: number, token: string, wishId: number, address: string, title: string): PublicWish | null {
  return db.transaction((tx) => {
    const current = ownedWishOnList(tx, userId, token, wishId)
    if (linksOf(current)[0] !== address || current.title !== hostOf(address)) return null
    return toPublicWish(tx.update(wishes).set({ title, updatedAt: new Date() }).where(eq(wishes.id, wishId)).returning().get())
  }, { behavior: 'immediate' })
}

/**
 * Makes the price that was read for `address` the wish's price. The fetch took a while, so the
 * wish may have moved on: when `address` is no longer its first link, or the wish has a price
 * by now, nothing changes and the answer is null.
 */
export function setWishPrice(db: Db, userId: number, token: string, wishId: number, address: string, price: Price): PublicWish | null {
  return db.transaction((tx) => {
    const current = ownedWishOnList(tx, userId, token, wishId)
    if (linksOf(current)[0] !== address || current.priceCents !== null) return null
    const set = { priceCents: price.cents, priceCurrency: price.currency, priceFromLink: true }
    recordChanges(tx, wishId, userId, current, set)
    return toPublicWish(tx.update(wishes).set({ ...set, updatedAt: new Date() }).where(eq(wishes.id, wishId)).returning().get())
  }, { behavior: 'immediate' })
}

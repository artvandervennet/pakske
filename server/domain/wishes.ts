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

export { ownedWishOnList }

export function addWish(db: Db, userId: number, token: string, { section: _section, titleFromLink: _named, ...input }: WishInput, sectionId?: number): PublicWish {
  return db.transaction((tx) => {
    const listId = ownedListId(tx, userId, token)
    assertRoom(tx, listId)
    const wish = tx.insert(wishes).values(input).returning().get()
    putOnList(tx, listId, wish.id, { sectionId })
    return toPublicWish(wish)
  }, { behavior: 'immediate' })
}

export function addWishes(db: Db, userId: number, token: string, items: readonly { title: string, url: string, price?: Price }[]): PublicWish[] {
  return db.transaction((tx) => {
    const listId = ownedListId(tx, userId, token)
    assertRoom(tx, listId, items.length)
    return items.map((item) => {
      const price = item.price ? { priceCents: item.price.cents, priceCurrency: item.price.currency, priceFromLink: true } : NO_PRICE
      const wish = tx.insert(wishes).values({ title: item.title, urls: [item.url], ...price }).returning().get()
      putOnList(tx, listId, wish.id)
      return toPublicWish(wish)
    })
  }, { behavior: 'immediate' })
}

/** The wish's links. A wish from before it could have several may hold no list at all. */
const linksOf = (wish: typeof wishes.$inferSelect): string[] => wish.urls ?? []

const hasOwnPhoto = (wish: typeof wishes.$inferSelect): boolean => wish.imageFile !== null && !wish.imageFromLink

const NO_PRICE = { priceCents: null, priceCurrency: null, priceFromLink: false } as const

const hasTypedPrice = (wish: typeof wishes.$inferSelect): boolean => wish.priceCents !== null && !wish.priceFromLink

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

export function deleteWish(db: Db, userId: number, token: string, wishId: number, options: DeleteOptions = {}): void {
  db.transaction((tx) => {
    ownedListId(tx, userId, token)
    if (!wishOnList(tx, token, wishId).live) throw new DomainError('not_found')
    takeOff(tx, userId, token, [wishId], options)
  }, { behavior: 'immediate' })
}

export interface DeleteOptions {
  clearForBuyers?: boolean
}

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

export function reorderWishes(db: Db, userId: number, token: string, layout: { wishIds: number[], sections?: { id: number, wishIds: number[] }[] }): void {
  db.transaction((tx) => {
    const listId = ownedListId(tx, userId, token)
    const current = livePublicWishes(tx, listId)
    const live = new Set(current.map(({ wish }) => wish.id))
    const listSectionIds = new Set(sectionsOf(tx, listId).map(section => section.id))
    const sections = (layout.sections ?? []).filter(section => listSectionIds.has(section.id))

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

function liveIdsInOrder(db: Db, listId: number): number[] {
  return livePublicWishes(db, listId).map(({ wish }) => wish.id)
}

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

export function setWishCover(db: Db, userId: number, token: string, wishId: number, address: string, imageFile: string): { wish: PublicWish | null, unused: string[] } {
  return db.transaction((tx) => {
    const current = ownedWishOnList(tx, userId, token, wishId)
    if (linksOf(current)[0] !== address || hasOwnPhoto(current)) return { wish: null, unused: unusedImages(tx, [imageFile]) }
    const forgotten = recordChanges(tx, wishId, userId, current, { imageFile, imageFromLink: true })
    const wish = tx.update(wishes).set({ imageFile, imageFromLink: true, updatedAt: new Date() }).where(eq(wishes.id, wishId)).returning().get()
    return { wish: toPublicWish(wish), unused: unusedImages(tx, [current.imageFile, ...forgotten]) }
  }, { behavior: 'immediate' })
}

export function setWishTitle(db: Db, userId: number, token: string, wishId: number, address: string, title: string): PublicWish | null {
  return db.transaction((tx) => {
    const current = ownedWishOnList(tx, userId, token, wishId)
    if (linksOf(current)[0] !== address || current.title !== hostOf(address)) return null
    return toPublicWish(tx.update(wishes).set({ title, updatedAt: new Date() }).where(eq(wishes.id, wishId)).returning().get())
  }, { behavior: 'immediate' })
}

export function setWishPrice(db: Db, userId: number, token: string, wishId: number, address: string, price: Price): PublicWish | null {
  return db.transaction((tx) => {
    const current = ownedWishOnList(tx, userId, token, wishId)
    if (linksOf(current)[0] !== address || current.priceCents !== null) return null
    const set = { priceCents: price.cents, priceCurrency: price.currency, priceFromLink: true }
    recordChanges(tx, wishId, userId, current, set)
    return toPublicWish(tx.update(wishes).set({ ...set, updatedAt: new Date() }).where(eq(wishes.id, wishId)).returning().get())
  }, { behavior: 'immediate' })
}

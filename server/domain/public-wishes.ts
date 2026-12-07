import { and, eq } from 'drizzle-orm'
import type { PublicWish } from '../../shared/schemas/list'
import type { Db } from '../db/client'
import { listSections, lists, listWishes, wishes } from '../db/schema'
import { inListOrder, onListNow } from './placement'

// What every viewer of a list gets for a wish. This file only knows about wishes and the list
// they are on; what buyers did lives elsewhere and is not imported here. A test checks that.

export function toPublicWish(row: typeof wishes.$inferSelect): PublicWish {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    // A wish from before it could have several links may hold nothing here.
    urls: row.urls ?? [],
    image: row.imageFile ? `/uploads/${row.imageFile}` : null,
    imageFromLink: row.imageFromLink,
    quantity: row.quantity,
    price: row.priceCents !== null && row.priceCurrency !== null
      ? { cents: row.priceCents, currency: row.priceCurrency, fromLink: row.priceFromLink }
      : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

/**
 * The wishes on a list now, in the list's order, each with the group it is in there (null for
 * none). The order and the groups depend on nothing but what its owners did.
 */
export function livePublicWishes(db: Db, listId: number): { wish: PublicWish, section: number | null }[] {
  return inListOrder(db.select({ wish: wishes, section: listSections.id }).from(listWishes)
    .innerJoin(wishes, eq(wishes.id, listWishes.wishId))
    .innerJoin(lists, eq(lists.id, listWishes.listId))
    .where(and(eq(listWishes.listId, listId), onListNow))
    .$dynamic())
    .all()
    .map(({ wish, section }) => ({ wish: toPublicWish(wish), section }))
}

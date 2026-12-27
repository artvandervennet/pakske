import { and, eq, inArray, isNull } from 'drizzle-orm'
import type { Db } from '../db/client'
import { invites, linkChanges, notices, wishLinks, wishes } from '../db/schema'
import { DomainError } from './errors'
import { ownedWishOnList, ownsWish } from './placement'
import { mayUnlink, unlink } from './sharing'

export type LinkField = 'title' | 'description' | 'urls' | 'quantity' | 'imageFile' | 'imageFromLink' | 'hideOwners'
type WishRow = typeof wishes.$inferSelect

type PriceColumns = Pick<WishRow, 'priceCents' | 'priceCurrency' | 'priceFromLink'>
const PRICE = 'price'
const priceOf = (wish: PriceColumns): PriceColumns => ({ priceCents: wish.priceCents, priceCurrency: wish.priceCurrency, priceFromLink: wish.priceFromLink })

const LINK_FIELDS: readonly LinkField[] = ['title', 'description', 'urls', 'quantity', 'imageFile', 'imageFromLink', 'hideOwners']
const isLinkField = (field: string): field is LinkField => (LINK_FIELDS as readonly string[]).includes(field)

/** A wish from before it could have several links may hold no list at all, which is an empty one. */
const held = (wish: WishRow, field: LinkField) => field === 'urls' ? wish.urls ?? [] : wish[field]

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)

/**
 * Someone else's change to a field is newer than the linker's, so undoing the link must not put
 * that field back: every other link on the wish forgets it.
 */
export function recordChanges(db: Db, wishId: number, userId: number, before: WishRow, after: Partial<Pick<WishRow, LinkField>> & Partial<PriceColumns>): string[] {
  const links = db.select({ id: wishLinks.id, userId: wishLinks.userId }).from(wishLinks).where(eq(wishLinks.wishId, wishId)).all()
  const own = links.find(link => link.userId === userId)
  const others = links.filter(link => link.userId !== userId).map(link => link.id)
  const forgotten: string[] = []
  const pictureChanged = after.imageFile !== undefined && after.imageFile !== before.imageFile
  const remember = (field: string, was: unknown) => {
    if (own) {
      db.insert(linkChanges).values({ linkId: own.id, field, before: JSON.stringify(was) }).onConflictDoNothing().run()
    }
    if (others.length > 0) {
      const gone = db.delete(linkChanges).where(and(inArray(linkChanges.linkId, others), eq(linkChanges.field, field)))
        .returning({ before: linkChanges.before }).all()
      if (field === 'imageFile') forgotten.push(...pictures(gone))
    }
  }
  for (const field of LINK_FIELDS) {
    // Where a picture came from (a link's cover, or the owner's own photo) goes with the picture:
    // remembered and forgotten together, also when one cover replaces another. Otherwise an undo
    // could put back "an own photo" beside a newer cover, which a new link then wouldn't replace.
    const changed = field === 'imageFromLink'
      ? pictureChanged
      : after[field] !== undefined && !same(after[field], held(before, field))
    if (changed) remember(field, held(before, field))
  }
  if (after.priceCents !== undefined && !same(priceOf({ ...before, ...after } as PriceColumns), priceOf(before))) remember(PRICE, priceOf(before))
  return forgotten
}

function pictures(rows: { before: string }[]): string[] {
  return rows.map(row => JSON.parse(row.before) as string | null).filter(file => file !== null)
}

export function unusedImages(db: Db, files: (string | null)[]): string[] {
  const unused: string[] = []
  for (const file of new Set(files)) {
    if (file === null) continue
    const onWish = db.select({ id: wishes.id }).from(wishes).where(eq(wishes.imageFile, file)).get()
    const remembered = db.select({ linkId: linkChanges.linkId }).from(linkChanges)
      .where(and(eq(linkChanges.field, 'imageFile'), eq(linkChanges.before, JSON.stringify(file)))).get()
    if (!onWish && !remembered) unused.push(file)
  }
  return unused
}

const linkedNotices = (wishId: number, linkerId: number) =>
  and(eq(notices.kind, 'wish_linked'), eq(notices.wishId, wishId), eq(notices.actorId, linkerId))

export function undoLink(db: Db, userId: number, token: string, wishId: number, linkerId: number): { unused: string[] } {
  return db.transaction((tx) => {
    const wish = ownedWishOnList(tx, userId, token, wishId)
    const held = tx.select({ id: notices.id }).from(notices).where(and(eq(notices.userId, userId), linkedNotices(wishId, linkerId))).get()
    if (!held) throw new DomainError('not_found')

    const link = tx.select({ id: wishLinks.id }).from(wishLinks)
      .where(and(eq(wishLinks.wishId, wishId), eq(wishLinks.userId, linkerId))).get()
    const replaced: (string | null)[] = []
    if (link) {
      const remembered = tx.select().from(linkChanges).where(eq(linkChanges.linkId, link.id)).all()
      const back: Partial<Pick<WishRow, LinkField>> & Partial<PriceColumns> = {}
      for (const row of remembered) {
        if (isLinkField(row.field)) Object.assign(back, { [row.field]: JSON.parse(row.before) })
        else if (row.field === PRICE) Object.assign(back, priceOf(JSON.parse(row.before) as PriceColumns))
      }
      if ('imageFile' in back) {
        replaced.push(wish.imageFile)
        // A picture remembered before covers existed says nothing about where it came from. It was a photo.
        back.imageFromLink ??= false
      }
      if (Object.keys(back).length > 0) {
        tx.update(wishes).set({ ...back, updatedAt: new Date() }).where(eq(wishes.id, wishId)).run()
      }
    }

    if (ownsWish(tx, wishId, linkerId) && mayUnlink(tx, wishId, userId, linkerId)) unlink(tx, userId, wishId, linkerId)

    if (link) tx.delete(wishLinks).where(eq(wishLinks.id, link.id)).run()
    tx.delete(notices).where(linkedNotices(wishId, linkerId)).run()
    return { unused: unusedImages(tx, replaced) }
  }, { behavior: 'immediate' })
}

export function dismissNotice(db: Db, userId: number, noticeId: string): { unused: string[] } {
  return db.transaction((tx) => {
    const notice = tx.select().from(notices).where(and(eq(notices.id, noticeId), eq(notices.userId, userId))).get()
    if (!notice) throw new DomainError('not_found')
    return { unused: unusedImages(tx, removeNotice(tx, notice)) }
  }, { behavior: 'immediate' })
}

/** Closing a notice about something a friend sent is the answer "no", and nobody says no to everything by clearing their notices. */
export function dismissNotices(db: Db, userId: number, noticeIds: string[]): { unused: string[] } {
  if (noticeIds.length === 0) return { unused: [] }
  return db.transaction((tx) => {
    const rows = tx.select().from(notices)
      .where(and(eq(notices.userId, userId), inArray(notices.id, noticeIds), isNull(notices.inviteId))).all()
    return { unused: unusedImages(tx, rows.flatMap(notice => removeNotice(tx, notice))) }
  }, { behavior: 'immediate' })
}

function removeNotice(tx: Db, notice: typeof notices.$inferSelect): string[] {
  tx.delete(notices).where(eq(notices.id, notice.id)).run()
  // Closing the notice about something a friend sent is the answer "no". Wishes that were
  // sent go. An invitation to a list stays, marked: its sender sees who is invited, and must
  // see the same whether this friend said no or said nothing.
  if (notice.inviteId !== null) {
    const sent = and(eq(invites.id, notice.inviteId), eq(invites.sentTo, notice.userId))
    tx.update(invites).set({ declinedAt: new Date() }).where(and(sent, eq(invites.kind, 'list'))).run()
    tx.delete(invites).where(and(sent, eq(invites.kind, 'wishes'))).run()
  }
  if (notice.kind !== 'wish_linked' || notice.wishId === null) return []

  const others = tx.select({ id: notices.id }).from(notices).where(linkedNotices(notice.wishId, notice.actorId)).get()
  if (others) return []
  const link = tx.select({ id: wishLinks.id }).from(wishLinks)
    .where(and(eq(wishLinks.wishId, notice.wishId), eq(wishLinks.userId, notice.actorId))).get()
  if (!link) return []
  const kept = pictures(tx.select({ before: linkChanges.before }).from(linkChanges)
    .where(and(eq(linkChanges.linkId, link.id), eq(linkChanges.field, 'imageFile'))).all())
  tx.delete(wishLinks).where(eq(wishLinks.id, link.id)).run()
  return kept
}

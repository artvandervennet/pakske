import { and, asc, desc, eq, gt, inArray, isNull, or } from 'drizzle-orm'
import type { InviteInput, ListTarget } from '../../shared/schemas/input'
import type { InviteView, NoticeKind } from '../../shared/schemas/list'
import type { Db } from '../db/client'
import { invites, inviteUses, inviteWishes, listOwners, lists, listWishes, users, wishes } from '../db/schema'
import { DomainError } from './errors'
import { areFriends } from './friends'
import { assertListRoom, listMyLists, ownedListId, ownersOfList, targetListId, wishesMarkedOn } from './lists'
import { addNotice } from './notices'
import { assertRoom, inListOrder, onListNow, ownsWish, putOnList, settleOwners } from './placement'
import { toPublicWish } from './public-wishes'
import { copyWishOnto, hideOwners } from './sharing'
import { newListToken } from './tokens'

export const MAX_OPEN_INVITES = 20

export const COPY_LINK_DAYS = 30

export const INVITE_LINK_DAYS = 7

const DAY = 24 * 60 * 60 * 1000

export const SENT_LIST_DAYS = 30

export const MAX_WAITING_SENDS = 20

type InviteState = InviteView['state']

function wishesStillOn(db: Db, inviteId: number, listId: number) {
  return inListOrder(db.select({ wish: wishes }).from(inviteWishes)
    .innerJoin(wishes, eq(wishes.id, inviteWishes.wishId))
    .innerJoin(listWishes, and(eq(listWishes.wishId, wishes.id), eq(listWishes.listId, listId)))
    .innerJoin(lists, eq(lists.id, listWishes.listId))
    .where(and(eq(inviteWishes.inviteId, inviteId), onListNow))
    .$dynamic())
    .all()
    .map(({ wish }) => wish)
}

function findInvite(db: Db, token: string, viewerId: number) {
  const invite = db.select().from(invites).where(eq(invites.token, token)).get()
  if (!invite) return undefined
  if (invite.sentTo !== null && invite.sentTo !== viewerId) return undefined
  // Declined: kept only so its sender sees no difference, and nothing to the friend any more.
  if (invite.declinedAt !== null) return undefined
  const list = db.select().from(lists).where(eq(lists.id, invite.listId)).get()!
  const owners = ownersOfList(db, list.id)
  const onList = invite.kind === 'wishes' ? wishesStillOn(db, invite.id, list.id) : []
  const gives = list.deletedAt === null
    && owners.some(owner => owner.userId === invite.createdBy)
    && (invite.kind === 'list' || onList.length > 0)

  // An invitation to a list always has an end. One without is from before it worked for more
  // than one person, and must not be a way in for everyone for ever.
  const endless = invite.kind === 'list' && invite.sentTo === null && invite.expiresAt === null
  let state: InviteState = 'open'
  if (!gives || invite.usedAt !== null || endless) state = 'closed'
  else if (invite.expiresAt !== null && invite.expiresAt.getTime() <= Date.now()) state = 'expired'
  else if (invite.createdBy === viewerId) state = 'own'
  else if (usedBy(db, invite.id, viewerId)) state = 'used'
  return { invite, list, owners, onList, state }
}

function usedBy(db: Db, inviteId: number, userId: number): boolean {
  return db.select({ userId: inviteUses.userId }).from(inviteUses)
    .where(and(eq(inviteUses.inviteId, inviteId), eq(inviteUses.userId, userId))).get() !== undefined
}

function namedWishes(db: Db, listId: number, input: InviteInput): { id: number, title: string }[] {
  if (input.kind !== 'wishes') return []
  const wishIds = [...new Set(input.wishIds)]
  const shown = inListOrder(db.select({ id: wishes.id, title: wishes.title }).from(listWishes)
    .innerJoin(wishes, eq(wishes.id, listWishes.wishId))
    .innerJoin(lists, eq(lists.id, listWishes.listId))
    .where(and(eq(listWishes.listId, listId), inArray(listWishes.wishId, wishIds), onListNow))
    .$dynamic())
    .all()
  if (shown.length !== wishIds.length) throw new DomainError('not_found')
  return shown
}

const hidesOwners = (input: InviteInput) => input.kind === 'wishes' && input.mode === 'linked' && input.hidden === true

export function createInvite(db: Db, userId: number, token: string, input: InviteInput): { invite: string } {
  if (input.kind === 'list') return listInviteLink(db, userId, token)
  return db.transaction((tx) => {
    const listId = ownedListId(tx, userId, token)
    const wishIds = namedWishes(tx, listId, input).map(wish => wish.id)

    const now = new Date()
    const open = tx.select({ id: invites.id }).from(invites)
      .where(and(eq(invites.listId, listId), eq(invites.kind, 'wishes'), isNull(invites.sentTo), isNull(invites.usedAt), or(isNull(invites.expiresAt), gt(invites.expiresAt, now))))
      .orderBy(asc(invites.id))
      .all()
    const dropping = open.slice(0, Math.max(0, open.length - (MAX_OPEN_INVITES - 1)))
    if (dropping.length > 0) tx.delete(invites).where(inArray(invites.id, dropping.map(row => row.id))).run()

    const copies = input.kind === 'wishes' && input.mode === 'copy'
    const made = tx.insert(invites).values({
      token: newListToken(),
      kind: input.kind,
      listId,
      createdBy: userId,
      mode: copies ? 'copy' : 'linked',
      hideOwners: hidesOwners(input),
      expiresAt: copies ? new Date(now.getTime() + COPY_LINK_DAYS * DAY) : null,
    }).returning({ id: invites.id, token: invites.token }).get()
    if (wishIds.length > 0) tx.insert(inviteWishes).values(wishIds.map(wishId => ({ inviteId: made.id, wishId }))).run()
    return { invite: made.token }
  }, { behavior: 'immediate' })
}

export function listInviteLink(db: Db, userId: number, token: string): { invite: string } {
  return db.transaction((tx) => {
    const listId = ownedListId(tx, userId, token)
    const now = new Date()
    const until = new Date(now.getTime() + INVITE_LINK_DAYS * DAY)
    const live = tx.select({ id: invites.id, token: invites.token }).from(invites)
      .where(and(eq(invites.listId, listId), eq(invites.createdBy, userId), eq(invites.kind, 'list'), isNull(invites.sentTo), gt(invites.expiresAt, now)))
      .orderBy(desc(invites.id))
      .get()
    if (live) {
      tx.update(invites).set({ expiresAt: until }).where(eq(invites.id, live.id)).run()
      return { invite: live.token }
    }
    const made = tx.insert(invites).values({ token: newListToken(), kind: 'list', listId, createdBy: userId, mode: 'linked', expiresAt: until })
      .returning({ token: invites.token }).get()
    return { invite: made.token }
  }, { behavior: 'immediate' })
}

export function sendInvite(db: Db, userId: number, token: string, input: InviteInput, friendIds: number[]): { sent: number } {
  return db.transaction((tx) => {
    const listId = ownedListId(tx, userId, token)
    const named = namedWishes(tx, listId, input)
    const wishIds = named.map(wish => wish.id)
    const friends = [...new Set(friendIds)]
    const owners = new Set(ownersOfList(tx, listId).map(owner => owner.userId))
    for (const friendId of friends) {
      if (!areFriends(tx, userId, friendId)) throw new DomainError('not_friends')
      if (input.kind === 'list' && owners.has(friendId)) throw new DomainError('forbidden')
    }

    const copies = input.kind === 'wishes' && input.mode === 'copy'
    const mode = copies ? 'copy' : 'linked'
    const kind: NoticeKind = input.kind === 'list' ? 'sent_list' : copies ? 'sent_copy' : 'sent_linked'
    const title = input.kind === 'list'
      ? tx.select({ title: lists.title }).from(lists).where(eq(lists.id, listId)).get()!.title
      : named[0]!.title
    const now = new Date()
    for (const friendId of friends) {
      const waiting = tx.select().from(invites)
        .where(and(eq(invites.createdBy, userId), eq(invites.sentTo, friendId)))
        .orderBy(asc(invites.id))
        .all()
      const again = waiting.filter(earlier => earlier.listId === listId && earlier.kind === input.kind && earlier.mode === mode
        && sameWishes(tx, earlier.id, wishIds))
      if (again.some(earlier => earlier.declinedAt !== null && earlier.expiresAt !== null && earlier.expiresAt > now)) continue
      const others = waiting.filter(earlier => !again.includes(earlier) && earlier.declinedAt === null)
      const dropping = [...again, ...others.slice(0, Math.max(0, others.length - (MAX_WAITING_SENDS - 1)))]
      if (dropping.length > 0) tx.delete(invites).where(inArray(invites.id, dropping.map(row => row.id))).run()

      const made = tx.insert(invites).values({
        token: newListToken(),
        kind: input.kind,
        listId,
        createdBy: userId,
        mode,
        hideOwners: hidesOwners(input),
        expiresAt: copies ? new Date(now.getTime() + COPY_LINK_DAYS * DAY) : input.kind === 'list' ? new Date(now.getTime() + SENT_LIST_DAYS * DAY) : null,
        sentTo: friendId,
      }).returning({ id: invites.id }).get()
      if (wishIds.length > 0) tx.insert(inviteWishes).values(wishIds.map(wishId => ({ inviteId: made.id, wishId }))).run()
      addNotice(tx, { userId: friendId, kind, actorId: userId, title, more: Math.max(0, wishIds.length - 1), inviteId: made.id })
    }
    return { sent: friends.length }
  }, { behavior: 'immediate' })
}

function sameWishes(db: Db, inviteId: number, wishIds: number[]): boolean {
  const theirs = db.select({ wishId: inviteWishes.wishId }).from(inviteWishes).where(eq(inviteWishes.inviteId, inviteId)).all()
  const named = new Set(wishIds)
  return theirs.length === named.size && theirs.every(row => named.has(row.wishId))
}

export function waitingSend(db: Db, inviteId: number, userId: number): string | null {
  const sent = db.select({ token: invites.token }).from(invites)
    .where(and(eq(invites.id, inviteId), eq(invites.sentTo, userId))).get()
  if (!sent) return null
  return findInvite(db, sent.token, userId)?.state === 'open' ? sent.token : null
}

export function getInviteView(db: Db, invite: string, viewerId: number): InviteView | undefined {
  const found = findInvite(db, invite, viewerId)
  if (!found) return undefined
  const from = db.select({ name: users.displayName }).from(users).where(eq(users.id, found.invite.createdBy)).get()!
  return {
    kind: found.invite.kind,
    mode: found.invite.mode,
    hidden: found.invite.hideOwners,
    state: found.state,
    from: from.name,
    yours: found.invite.createdBy === viewerId,
    listTitle: found.list.title,
    joined: found.invite.kind === 'list' && found.invite.createdBy !== viewerId && found.list.deletedAt === null
      && found.owners.some(owner => owner.userId === viewerId)
      ? found.list.token
      : null,
    wishes: found.state === 'open'
      ? found.onList.map(wish => ({
          id: wish.id,
          title: wish.title,
          image: toPublicWish(wish).image,
          owned: ownsWish(db, wish.id, viewerId),
        }))
      : [],
    mine: listMyLists(db, viewerId),
  }
}

function chosenFrom<Wish extends { id: number }>(onList: Wish[], wishIds: number[] | undefined): Wish[] {
  if (!wishIds) return onList
  const named = new Set(wishIds)
  if (named.size === 0) throw new DomainError('validation')
  const chosen = onList.filter(wish => named.has(wish.id))
  if (chosen.length !== named.size) throw new DomainError('not_found')
  return chosen
}

/** It all happens in one transaction, so of two people at once only one gets a link that works once. */
export function acceptInvite(db: Db, userId: number, invite: string, target: ListTarget | null, wishIds?: number[]): { token: string } {
  return db.transaction((tx) => {
    const found = findInvite(tx, invite, userId)
    if (!found) throw new DomainError('not_found')
    if (found.state === 'own') throw new DomainError('forbidden')
    if (found.state !== 'open') throw new DomainError('invite_closed')
    const { list, owners, onList } = found
    const maker = found.invite.createdBy
    const sent = found.invite.sentTo !== null
    const spend = () => {
      if (sent) tx.delete(invites).where(eq(invites.id, found.invite.id)).run()
      else tx.update(invites).set({ usedAt: new Date() }).where(eq(invites.id, found.invite.id)).run()
    }

    if (found.invite.kind === 'list') {
      if (owners.some(owner => owner.userId === userId)) throw new DomainError('forbidden')
      assertListRoom(tx, userId)
      tx.insert(listOwners).values({ listId: list.id, userId }).run()
      settleOwners(tx, wishesMarkedOn(tx, list.id))
      for (const owner of owners) {
        addNotice(tx, { userId: owner.userId, kind: 'list_joined', actorId: userId, title: list.title, listId: list.id })
      }
      tx.delete(invites).where(and(eq(invites.listId, list.id), eq(invites.kind, 'list'), eq(invites.sentTo, userId))).run()
      return { token: list.token }
    }

    if (!target) throw new DomainError('validation')
    const chosen = chosenFrom(onList, wishIds)
    if (found.invite.mode === 'copy') {
      const landing = targetListId(tx, userId, target)
      assertRoom(tx, landing.id, chosen.length)
      for (const wish of chosen) copyWishOnto(tx, wish, landing.id)
      if (sent) spend()
      else tx.insert(inviteUses).values({ inviteId: found.invite.id, userId }).run()
      return { token: landing.token }
    }

    const arriving = chosen.filter(wish => !ownsWish(tx, wish.id, userId))
    if (arriving.length === 0) throw new DomainError('forbidden')
    const landing = targetListId(tx, userId, target)
    assertRoom(tx, landing.id, arriving.length)
    for (const wish of arriving) {
      putOnList(tx, landing.id, wish.id)
      if (found.invite.hideOwners) hideOwners(tx, userId, wish.id)
    }
    const [first] = arriving
    addNotice(tx, { userId: maker, kind: sent ? 'share_accepted' : 'joint_link_used', actorId: userId, title: first!.title, more: arriving.length - 1, wishId: first!.id })
    spend()
    return { token: landing.token }
  }, { behavior: 'immediate' })
}

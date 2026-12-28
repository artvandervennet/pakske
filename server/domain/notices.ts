import { and, asc, count, desc, eq, isNotNull, isNull, ne, or, sql } from 'drizzle-orm'
import type { Db } from '../db/client'
import { friendships, listFriends, listOwners, lists, listVisits, listWishes, notices, received, santaGroups, santaMembers, users, wishes, wishLinks } from '../db/schema'
import type { NoticeKind, NoticeView } from '../../shared/schemas/list'
import { addedWishes } from './follows'
import { goneWish } from './gone-wishes'
import { waitingSend } from './invites'
import { onListNow } from './placement'

// `./invites` uses `addNotice` and this file its `waitingSend`: each only calls the other's
// functions, never at load.

export function addNotice(db: Db, notice: {
  userId: number
  kind: NoticeKind
  actorId: number
  title: string
  more?: number
  wishId?: number
  listId?: number
  inviteId?: number
  santaGroupId?: number
}): void {
  db.insert(notices).values(notice).run()
}

export function listNotices(db: Db, userId: number): NoticeView[] {
  const rows = db.select({ notice: notices, actor: users.displayName, imageFile: users.imageFile, friend: friendships.userLow, giftId: received.id, useBy: received.useBy }).from(notices)
    .innerJoin(users, eq(users.id, notices.actorId))
    .leftJoin(received, eq(received.id, notices.receivedId))
    .leftJoin(friendships, or(
      and(eq(friendships.userLow, notices.actorId), eq(friendships.userHigh, notices.userId)),
      and(eq(friendships.userHigh, notices.actorId), eq(friendships.userLow, notices.userId)),
    ))
    .where(eq(notices.userId, userId))
    .orderBy(desc(notices.createdAt), desc(sql`${notices}.rowid`))
    .all()
  return rows.flatMap(({ notice, actor, imageFile, friend, giftId, useBy }) => {
    const invite = notice.inviteId === null ? null : waitingSend(db, notice.inviteId, userId)
    if (notice.inviteId !== null && invite === null) return []
    const news = notice.kind === 'wishes_added' ? addedWishes(db, userId, notice) : null
    if (notice.kind === 'wishes_added' && news === null) return []
    const gone = notice.kind === 'wish_gone' ? goneWish(db, userId, notice) : null
    if (notice.kind === 'wish_gone' && gone === null) return []
    const token = news ? news.token : gone ? gone.token : notice.kind === 'list_shown'
      ? shownToken(db, userId, notice.listId)
      : notice.kind === 'message_answered'
        ? shownToken(db, userId, notice.listId) ?? openedToken(db, userId, notice.listId)
        : noticeToken(db, userId, notice.wishId, notice.listId)
    // Someone wrote to the list's owners: that notice says so and names nobody. Its row has the
    // recipient as its actor, so there is no one to name.
    // The same goes for a reminder and for a wish that is gone: those come from nobody.
    const nameless = notice.kind === 'list_message' || notice.kind === 'gift_expires' || gone !== null
    const undoable = notice.kind === 'wish_linked' && token !== null && notice.wishId !== null
      && db.select({ id: wishLinks.id }).from(wishLinks)
        .where(and(eq(wishLinks.wishId, notice.wishId), eq(wishLinks.userId, notice.actorId))).get() !== undefined
    return [{
      id: notice.id,
      kind: notice.kind as NoticeKind,
      actor: nameless ? '' : actor,
      actorId: nameless ? 0 : notice.actorId,
      picture: !nameless && friend !== null && imageFile ? `/uploads/${imageFile}` : null,
      title: news?.title ?? notice.title,
      more: news ? news.wishes.length : notice.more,
      token,
      wishId: news ? news.wishes.length === 1 ? news.wishes[0]!.id : null : notice.wishId,
      ...(news && { owners: news.owners, wishes: news.wishes }),
      ...(gone && { list: gone.list, owners: gone.owners }),
      ...(giftId !== null && useBy !== null && { gift: { id: giftId, useBy } }),
      invite,
      santa: notice.santaGroupId === null ? null : santaToken(db, userId, notice.santaGroupId),
      canUndo: undoable,
      fresh: notice.seenAt === null,
      createdAt: notice.createdAt.toISOString(),
    }]
  })
}

function noticeToken(db: Db, userId: number, wishId: number | null, listId: number | null): string | null {
  if (wishId !== null) {
    const shown = db.select({ token: lists.token }).from(listWishes)
      .innerJoin(wishes, eq(wishes.id, listWishes.wishId))
      .innerJoin(lists, eq(lists.id, listWishes.listId))
      .innerJoin(listOwners, eq(listOwners.listId, lists.id))
      .where(and(eq(listWishes.wishId, wishId), eq(listOwners.userId, userId), onListNow))
      .orderBy(asc(lists.id))
      .get()
    if (shown) return shown.token
  }
  if (listId !== null) {
    const own = db.select({ token: lists.token }).from(lists)
      .innerJoin(listOwners, eq(listOwners.listId, lists.id))
      .where(and(eq(lists.id, listId), eq(listOwners.userId, userId), isNull(lists.deletedAt)))
      .get()
    if (own) return own.token
  }
  return null
}

function shownToken(db: Db, userId: number, listId: number | null): string | null {
  if (listId === null) return null
  const shown = db.select({ token: lists.token }).from(listFriends)
    .innerJoin(lists, eq(lists.id, listFriends.listId))
    .innerJoin(listOwners, and(eq(listOwners.listId, lists.id), eq(listOwners.userId, listFriends.shownBy)))
    .where(and(eq(listFriends.listId, listId), eq(listFriends.userId, userId), isNull(listFriends.hiddenAt), isNull(lists.deletedAt)))
    .get()
  return shown?.token ?? null
}

function openedToken(db: Db, userId: number, listId: number | null): string | null {
  if (listId === null) return null
  const opened = db.select({ token: lists.token }).from(listVisits)
    .innerJoin(lists, eq(lists.id, listVisits.listId))
    .where(and(eq(listVisits.listId, listId), eq(listVisits.userId, userId), isNull(lists.deletedAt)))
    .get()
  return opened?.token ?? null
}

function santaToken(db: Db, userId: number, groupId: number): string | null {
  const group = db.select({ token: santaGroups.token }).from(santaGroups)
    .innerJoin(santaMembers, eq(santaMembers.groupId, santaGroups.id))
    .where(and(eq(santaGroups.id, groupId), eq(santaMembers.userId, userId)))
    .get()
  return group?.token ?? null
}

export function countUnseen(db: Db, userId: number): number {
  const plain = db.select({ unseen: count() }).from(notices)
    .where(and(eq(notices.userId, userId), isNull(notices.seenAt), isNull(notices.inviteId), ne(notices.kind, 'wishes_added'))).get()!.unseen
  const news = db.select({ id: notices.id, listId: notices.listId }).from(notices)
    .where(and(eq(notices.userId, userId), isNull(notices.seenAt), eq(notices.kind, 'wishes_added'))).all()
  const sent = db.select({ inviteId: notices.inviteId }).from(notices)
    .where(and(eq(notices.userId, userId), isNull(notices.seenAt), isNotNull(notices.inviteId))).all()
  return plain + sent.filter(row => waitingSend(db, row.inviteId!, userId) !== null).length + news.filter(row => addedWishes(db, userId, row) !== null).length
}

export function markNoticesSeen(db: Db, userId: number): void {
  db.update(notices).set({ seenAt: new Date() })
    .where(and(eq(notices.userId, userId), isNull(notices.seenAt))).run()
}

import { alias } from 'drizzle-orm/sqlite-core'
import { and, asc, eq, isNull, or } from 'drizzle-orm'
import { plainAmount } from '../../shared/utils/price'
import type { Db } from '../db/client'
import {
  friendLinks, friendRequests, friendships, ideas, invites, inviteUses, listFollows, listFriends, listMessages, listOwners, lists,
  listSections, listThreads, listVisits, listWishes, notes, notices, ownGifts, purchases, received, santaGroups, santaMembers, toFindNames, toFindSkips, users, wishes,
} from '../db/schema'
import { DomainError } from './errors'
import { ideaImageUrl } from './ideas'
import { inListOrder, onListNow } from './placement'
import { sectionsOf } from './sections'

const iso = (moment: Date | null) => moment?.toISOString() ?? null
const picture = (file: string | null) => file ? `/uploads/${file}` : null

export function exportAccount(db: Db, userId: number, at = new Date()) {
  const me = db.select().from(users).where(eq(users.id, userId)).get()
  if (!me) throw new DomainError('not_found')
  const nameOf = (id: number | null) => id === null
    ? null
    : db.select({ name: users.displayName }).from(users).where(eq(users.id, id)).get()?.name ?? null
  const liveTitle = (title: string, deletedAt: Date | null) => deletedAt === null ? title : null

  const mine = db.select({ id: lists.id, title: lists.title, note: lists.note, token: lists.token, createdAt: lists.createdAt }).from(lists)
    .innerJoin(listOwners, eq(listOwners.listId, lists.id))
    .where(and(eq(listOwners.userId, userId), isNull(lists.deletedAt)))
    .orderBy(asc(lists.id))
    .all()

  const other = alias(users, 'other')
  return {
    madeAt: at.toISOString(),
    account: {
      name: me.displayName,
      email: me.email,
      picture: picture(me.imageFile),
      googleLinked: me.googleSub !== null,
      givesAnonymouslyByDefault: me.anonymousDefault,
      currency: me.currency,
      emailConfirmedAt: iso(me.emailConfirmedAt),
      mailLanguage: me.locale,
      yearlyReminder: me.holidayMail !== 'off',
      lastReminderOn: me.holidayMailedOn,
      mailsAboutNewVersions: me.changelogMailedTo !== null,
      lastVersionMailed: me.changelogMailedTo,
      lastVersionMailOn: me.changelogMailedOn,
      eveningMailWithNotices: me.noticeMail,
      lastEveningMailOn: me.noticesMailedOn,
      madeAt: iso(me.createdAt),
    },
    lists: mine.map(list => ({
      title: list.title,
      note: list.note,
      link: `/l/${list.token}`,
      madeAt: iso(list.createdAt),
      sharedWith: db.select({ id: users.id, name: users.displayName }).from(listOwners)
        .innerJoin(users, eq(users.id, listOwners.userId))
        .where(eq(listOwners.listId, list.id))
        .all()
        .filter(owner => owner.id !== userId)
        .map(owner => owner.name),
      shownToFriends: db.select({ name: users.displayName }).from(listFriends)
        .innerJoin(users, eq(users.id, listFriends.userId))
        .where(and(eq(listFriends.listId, list.id), eq(listFriends.shownBy, userId)))
        .all()
        .map(friend => friend.name),
      groups: sectionsOf(db, list.id).map(section => section.title),
      wishes: inListOrder(db.select({ wish: wishes, addedAt: listWishes.addedAt, group: listSections.title, namesLists: listWishes.namesLists }).from(listWishes)
        .innerJoin(wishes, eq(wishes.id, listWishes.wishId))
        .innerJoin(lists, eq(lists.id, listWishes.listId))
        .where(and(eq(listWishes.listId, list.id), onListNow))
        .$dynamic())
        .all()
        .map(({ wish, addedAt, group, namesLists }) => ({
          title: wish.title,
          description: wish.description,
          links: wish.urls ?? [],
          quantity: wish.quantity,
          price: wish.priceCents !== null && wish.priceCurrency !== null
            ? { amount: plainAmount({ cents: wish.priceCents, currency: wish.priceCurrency }), currency: wish.priceCurrency }
            : null,
          picture: picture(wish.imageFile),
          group,
          hidesWhoSharesIt: wish.hideOwners,
          namesYourOtherLists: namesLists,
          addedAt: iso(addedAt),
        })),
    })),
    giving: db.select({ title: wishes.title, quantity: purchases.quantity, anonymous: purchases.anonymous, inHand: purchases.inHand, giveOn: purchases.giveOn, since: purchases.createdAt })
      .from(purchases).innerJoin(wishes, eq(wishes.id, purchases.wishId))
      .where(eq(purchases.userId, userId)).orderBy(asc(purchases.id)).all()
      .map(row => ({ wish: row.title, quantity: row.quantity, anonymous: row.anonymous, bought: row.inHand, givenOn: row.giveOn, since: iso(row.since) })),
    received: db.select().from(received).where(eq(received.userId, userId)).orderBy(asc(received.id)).all()
      .map(row => ({ title: row.title, from: nameOf(row.fromUserId) ?? row.fromName, quantity: row.quantity, on: row.receivedOn, useBy: row.useBy, usedAt: iso(row.usedAt), note: row.note, writtenAt: iso(row.createdAt) })),
    ownGifts: db.select().from(ownGifts).where(eq(ownGifts.userId, userId)).orderBy(asc(ownGifts.id)).all()
      .map(row => ({ title: row.title, for: row.forName, bought: row.inHand, writtenAt: iso(row.createdAt) })),
    ideas: db.select({ idea: ideas, listTitle: lists.title, deletedAt: lists.deletedAt, token: lists.token }).from(ideas)
      .innerJoin(lists, eq(lists.id, ideas.listId))
      .where(eq(ideas.userId, userId)).orderBy(asc(ideas.id)).all()
      .map(({ idea, listTitle, deletedAt, token }) => ({
        list: liveTitle(listTitle, deletedAt),
        title: idea.title,
        description: idea.description,
        links: idea.urls ?? [],
        quantity: idea.quantity,
        price: idea.priceCents !== null && idea.priceCurrency !== null
          ? { amount: plainAmount({ cents: idea.priceCents, currency: idea.priceCurrency }), currency: idea.priceCurrency }
          : null,
        picture: ideaImageUrl(idea, token),
        giving: idea.giving,
        bought: idea.inHand,
        writtenAt: iso(idea.createdAt),
      })),
    stillToFind: {
      names: db.select().from(toFindNames).where(eq(toFindNames.userId, userId)).orderBy(asc(toFindNames.id)).all()
        .map(row => ({ name: row.name, addedAt: iso(row.createdAt) })),
      takenOff: db.select({ personId: toFindSkips.personId, at: toFindSkips.createdAt }).from(toFindSkips)
        .where(eq(toFindSkips.userId, userId)).orderBy(asc(toFindSkips.createdAt), asc(toFindSkips.personId)).all()
        .map(row => ({ name: nameOf(row.personId), at: iso(row.at) })),
    },
    notes: db.select({ title: wishes.title, body: notes.body, writtenAt: notes.createdAt, editedAt: notes.editedAt })
      .from(notes).innerJoin(wishes, eq(wishes.id, notes.wishId))
      .where(eq(notes.userId, userId)).orderBy(asc(notes.createdAt)).all()
      .map(row => ({ wish: row.title, body: row.body, writtenAt: iso(row.writtenAt), editedAt: iso(row.editedAt) })),
    messages: db.select({ title: lists.title, deletedAt: lists.deletedAt, fromOwner: listMessages.fromOwner, body: listMessages.body, writtenAt: listMessages.createdAt, editedAt: listMessages.editedAt })
      .from(listMessages)
      .innerJoin(listThreads, eq(listThreads.id, listMessages.threadId))
      .innerJoin(lists, eq(lists.id, listThreads.listId))
      .where(eq(listMessages.userId, userId)).orderBy(asc(listMessages.createdAt)).all()
      .map(row => ({ list: liveTitle(row.title, row.deletedAt), asOwner: row.fromOwner, body: row.body, writtenAt: iso(row.writtenAt), editedAt: iso(row.editedAt) })),
    visitedLists: db.select({ title: lists.title, deletedAt: lists.deletedAt, openedAt: listVisits.openedAt })
      .from(listVisits).innerJoin(lists, eq(lists.id, listVisits.listId))
      .where(eq(listVisits.userId, userId)).orderBy(asc(listVisits.openedAt)).all()
      .map(row => ({ list: liveTitle(row.title, row.deletedAt), lastOpenedAt: iso(row.openedAt) })),
    followedLists: db.select({ title: lists.title, deletedAt: lists.deletedAt, since: listFollows.createdAt, until: listFollows.toldUntil })
      .from(listFollows).innerJoin(lists, eq(lists.id, listFollows.listId))
      .where(eq(listFollows.userId, userId)).orderBy(asc(listFollows.createdAt)).all()
      .map(row => ({ list: liveTitle(row.title, row.deletedAt), since: iso(row.since), toldUntil: iso(row.until) })),
    friends: db.select({ low: friendships.userLow, high: friendships.userHigh, since: friendships.createdAt }).from(friendships)
      .where(or(eq(friendships.userLow, userId), eq(friendships.userHigh, userId))).all()
      .map(row => ({ name: nameOf(row.low === userId ? row.high : row.low), since: iso(row.since) })),
    friendRequests: {
      // Whether one was declined is left out: the site never tells its sender either.
      sent: db.select({ name: other.displayName, sentAt: friendRequests.createdAt }).from(friendRequests)
        .innerJoin(other, eq(other.id, friendRequests.toUser))
        .where(eq(friendRequests.fromUser, userId)).all()
        .map(row => ({ to: row.name, sentAt: iso(row.sentAt) })),
      received: db.select({ name: other.displayName, status: friendRequests.status, sentAt: friendRequests.createdAt }).from(friendRequests)
        .innerJoin(other, eq(other.id, friendRequests.fromUser))
        .where(eq(friendRequests.toUser, userId)).all()
        .map(row => ({ from: row.name, declined: row.status === 'declined', sentAt: iso(row.sentAt) })),
    },
    links: {
      made: db.select({ kind: invites.kind, mode: invites.mode, hidden: invites.hideOwners, title: lists.title, deletedAt: lists.deletedAt, sentTo: invites.sentTo, madeAt: invites.createdAt, expiresAt: invites.expiresAt })
        .from(invites).innerJoin(lists, eq(lists.id, invites.listId))
        .where(eq(invites.createdBy, userId)).orderBy(asc(invites.id)).all()
        .map(row => ({ shares: row.kind, as: row.mode, hidden: row.hidden, list: liveTitle(row.title, row.deletedAt), sentTo: nameOf(row.sentTo), madeAt: iso(row.madeAt), expiresAt: iso(row.expiresAt) })),
      used: db.select({ title: lists.title, deletedAt: lists.deletedAt, usedAt: inviteUses.usedAt })
        .from(inviteUses).innerJoin(invites, eq(invites.id, inviteUses.inviteId)).innerJoin(lists, eq(lists.id, invites.listId))
        .where(eq(inviteUses.userId, userId)).all()
        .map(row => ({ list: liveTitle(row.title, row.deletedAt), usedAt: iso(row.usedAt) })),
      friendLinks: db.select({ madeAt: friendLinks.createdAt, expiresAt: friendLinks.expiresAt, usedAt: friendLinks.usedAt }).from(friendLinks)
        .where(eq(friendLinks.createdBy, userId)).orderBy(asc(friendLinks.id)).all()
        .map(row => ({ madeAt: iso(row.madeAt), expiresAt: iso(row.expiresAt), usedAt: iso(row.usedAt) })),
    },
    secretSanta: db.select({ title: santaGroups.title, joinedAt: santaMembers.joinedAt, listId: santaMembers.listId, givesTo: santaMembers.givesTo })
      .from(santaMembers).innerJoin(santaGroups, eq(santaGroups.id, santaMembers.groupId))
      .where(eq(santaMembers.userId, userId)).orderBy(asc(santaMembers.joinedAt)).all()
      .map(row => ({
        group: row.title,
        joinedAt: iso(row.joinedAt),
        list: mine.find(list => list.id === row.listId)?.title ?? null,
        drew: nameOf(row.givesTo),
      })),
    notices: db.select({ kind: notices.kind, title: notices.title, at: notices.createdAt, seenAt: notices.seenAt }).from(notices)
      .where(eq(notices.userId, userId)).orderBy(asc(notices.createdAt)).all()
      .map(row => ({ kind: row.kind, about: row.title, at: iso(row.at), seenAt: iso(row.seenAt) })),
  }
}

export type AccountExport = ReturnType<typeof exportAccount>

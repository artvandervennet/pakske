import { and, asc, count, eq, isNull, ne, sql } from 'drizzle-orm'
import type { SQL } from 'drizzle-orm'
import type { ListThread, NoticeKind } from '../../shared/schemas/list'
import type { Db } from '../db/client'
import { listMessages, listThreads, lists, notices, users } from '../db/schema'
import { DomainError } from './errors'
import { ownedListId, ownersOfList } from './lists'
import { addNotice } from './notices'

const MAX_MESSAGES_PER_THREAD = 200
const MAX_THREADS_PER_LIST = 200

type Thread = typeof listThreads.$inferSelect

function liveList(db: Db, token: string) {
  const list = db.select({ id: lists.id, title: lists.title }).from(lists)
    .where(and(eq(lists.token, token), isNull(lists.deletedAt))).get()
  if (!list) throw new DomainError('not_found')
  return list
}

function tell(db: Db, userId: number, kind: NoticeKind, actorId: number, list: { id: number, title: string }): void {
  db.delete(notices).where(and(eq(notices.userId, userId), eq(notices.kind, kind), eq(notices.listId, list.id))).run()
  addNotice(db, { userId, kind, actorId, title: list.title, listId: list.id })
}

// A notice about a message goes when nothing is left of what it tells: it would open a list without one.
function untell(db: Db, listId: number, writerId: number | null): void {
  const said = (...which: SQL[]) => db.select({ id: listMessages.id }).from(listMessages)
    .innerJoin(listThreads, eq(listThreads.id, listMessages.threadId))
    .where(and(eq(listThreads.listId, listId), ...which)).get() !== undefined
  if (!said(eq(listMessages.fromOwner, false))) {
    db.delete(notices).where(and(eq(notices.kind, 'list_message'), eq(notices.listId, listId))).run()
  }
  if (writerId !== null && !said(eq(listMessages.fromOwner, true), eq(listThreads.userId, writerId))) {
    db.delete(notices).where(and(eq(notices.kind, 'message_answered'), eq(notices.listId, listId), eq(notices.userId, writerId))).run()
  }
}

export function sendMessage(db: Db, userId: number, token: string, body: string, threadId?: string): { id: string, thread: string } {
  return db.transaction((tx) => {
    const list = liveList(tx, token)
    const owners = ownersOfList(tx, list.id).map(owner => owner.userId)
    const fromOwner = owners.includes(userId)

    let thread: Thread | undefined
    if (fromOwner) {
      if (threadId === undefined) throw new DomainError('forbidden')
      thread = tx.select().from(listThreads).where(and(eq(listThreads.id, threadId), eq(listThreads.listId, list.id))).get()
      if (!thread) throw new DomainError('not_found')
    }
    else {
      if (owners.length === 0) throw new DomainError('forbidden')
      thread = tx.select().from(listThreads).where(and(eq(listThreads.listId, list.id), eq(listThreads.userId, userId))).get()
      if (!thread) {
        const { total } = tx.select({ total: count() }).from(listThreads).where(eq(listThreads.listId, list.id)).get()!
        if (total >= MAX_THREADS_PER_LIST) throw new DomainError('message_limit')
        thread = tx.insert(listThreads).values({ listId: list.id, userId }).returning().get()
      }
    }

    const { total } = tx.select({ total: count() }).from(listMessages).where(eq(listMessages.threadId, thread.id)).get()!
    if (total >= MAX_MESSAGES_PER_THREAD) throw new DomainError('message_limit')
    const message = tx.insert(listMessages).values({ threadId: thread.id, fromOwner, userId, body }).returning({ id: listMessages.id }).get()

    if (!fromOwner) {
      // The notice's actor is the owner themselves: the row then holds nothing about who wrote,
      // and `listNotices` sends no name with it.
      for (const owner of owners) tell(tx, owner, 'list_message', owner, list)
    }
    else if (thread.userId !== null && !owners.includes(thread.userId)) {
      tell(tx, thread.userId, 'message_answered', userId, list)
    }
    return { id: message.id, thread: thread.id }
  }, { behavior: 'immediate' })
}

export function threadsFor(db: Db, viewerId: number, token: string): ListThread[] {
  const list = db.select({ id: lists.id }).from(lists).where(and(eq(lists.token, token), isNull(lists.deletedAt))).get()
  if (!list) return []
  const owns = ownersOfList(db, list.id).some(owner => owner.userId === viewerId)
  const rows = db.select({
    thread: listThreads.id,
    id: listMessages.id,
    fromOwner: listMessages.fromOwner,
    userId: listMessages.userId,
    name: users.displayName,
    body: listMessages.body,
    createdAt: listMessages.createdAt,
    editedAt: listMessages.editedAt,
  }).from(listMessages)
    .innerJoin(listThreads, eq(listThreads.id, listMessages.threadId))
    // Only an owner's name is looked up: the other side's never leaves the table.
    .leftJoin(users, and(eq(users.id, listMessages.userId), eq(listMessages.fromOwner, true)))
    .where(and(eq(listThreads.listId, list.id), owns ? undefined : eq(listThreads.userId, viewerId)))
    .orderBy(asc(listMessages.createdAt), asc(sql`${listMessages}.rowid`))
    .all()

  const threads = new Map<string, ListThread>()
  for (const row of rows) {
    const thread = threads.get(row.thread) ?? { id: row.thread, messages: [] }
    threads.delete(row.thread)
    threads.set(row.thread, thread)
    thread.messages.push({
      id: row.id,
      fromOwner: row.fromOwner,
      owner: row.fromOwner ? row.name : null,
      mine: row.userId === viewerId,
      body: row.body,
      createdAt: row.createdAt.toISOString(),
      // Whether, not when: an owner reads this without a name, and a time is one more thing to match a person by.
      edited: row.editedAt !== null,
    })
  }
  return [...threads.values()].reverse()
}

export function editMessage(db: Db, userId: number, messageId: string, body: string): void {
  db.transaction((tx) => {
    const own = and(eq(listMessages.id, messageId), eq(listMessages.userId, userId))
    if (!tx.select({ id: listMessages.id }).from(listMessages).where(own).get()) throw new DomainError('not_found')
    tx.update(listMessages).set({ body, editedAt: new Date() }).where(and(own, ne(listMessages.body, body))).run()
  }, { behavior: 'immediate' })
}

export function deleteMessage(db: Db, userId: number, messageId: string): void {
  db.transaction((tx) => {
    const gone = tx.delete(listMessages).where(and(eq(listMessages.id, messageId), eq(listMessages.userId, userId)))
      .returning({ threadId: listMessages.threadId }).get()
    if (!gone) throw new DomainError('not_found')
    const thread = tx.select().from(listThreads).where(eq(listThreads.id, gone.threadId)).get()!
    const left = tx.select({ id: listMessages.id }).from(listMessages).where(eq(listMessages.threadId, gone.threadId)).get()
    if (!left) tx.delete(listThreads).where(eq(listThreads.id, gone.threadId)).run()
    untell(tx, thread.listId, thread.userId)
  }, { behavior: 'immediate' })
}

export function deleteThread(db: Db, userId: number, token: string, threadId: string): void {
  db.transaction((tx) => {
    const listId = ownedListId(tx, userId, token)
    const gone = tx.delete(listThreads).where(and(eq(listThreads.id, threadId), eq(listThreads.listId, listId)))
      .returning({ userId: listThreads.userId }).get()
    if (!gone) throw new DomainError('not_found')
    untell(tx, listId, gone.userId)
  }, { behavior: 'immediate' })
}

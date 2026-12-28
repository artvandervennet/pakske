import { readdirSync } from 'node:fs'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { fill, PEOPLE } from '../scripts/seed/fill'
import { listFriends, listRequests } from '../server/domain/friends'
import { followedLists } from '../server/domain/follows'
import { listOwnedLists } from '../server/domain/lists'
import { listNotices } from '../server/domain/notices'
import { listReceived } from '../server/domain/received'
import { listGroups } from '../server/domain/santa'
import { listGiven } from '../server/domain/purchases'
import { users, wishes } from '../server/db/schema'
import { expectOwnersSettled, makeDb } from './helpers'

const pictures = new Set(readdirSync('scripts/seed/pictures'))
const uids = Object.fromEntries(PEOPLE.map(({ key }) => [key, `uid-${key}`]))

describe('the example data', () => {
  const db = makeDb()
  const used: string[] = []
  const before = Date.now()
  const made = fill(db, { uids, picture: name => (used.push(`${name}.jpg`), `${String(used.length).padStart(32, '0')}.jpg`) })
  const me = db.select().from(users).where(eq(users.email, 'me@vandervennet.art')).get()!

  it('is enough to look around in', () => {
    expect(made.people).toBe(PEOPLE.length)
    expect(made.lists).toBeGreaterThan(15)
    expect(made.wishes).toBeGreaterThan(100)
    expect(listOwnedLists(db, me.id).length).toBeGreaterThan(2)
    expect(listFriends(db, me.id).length).toBe(10)
    expect(listRequests(db, me.id).incoming.length).toBe(2)
    expect(listNotices(db, me.id).length).toBeGreaterThan(3)
    expect(listReceived(db, me.id).length).toBe(5)
    expect(listGiven(db, me.id).length).toBeGreaterThan(2)
    expect(listGroups(db, me.id).length).toBe(2)
    expect(followedLists(db, me.id).length).toBe(2)
  })

  it('keeps the site\'s own rules', () => expectOwnersSettled(db))

  it('uses pictures that are there', () => {
    expect(used.filter(name => !pictures.has(name))).toEqual([])
  })

  it('happened over months, and leaves the clock as it was', () => {
    const moments = db.select({ at: wishes.createdAt }).from(wishes).all().map(row => row.at.getTime())
    expect(before - Math.min(...moments)).toBeGreaterThan(100 * 24 * 60 * 60 * 1000)
    expect(Math.max(...moments)).toBeLessThanOrEqual(Date.now())
    expect(new Date().getTime()).toBeGreaterThanOrEqual(before)
  })

  it('confirms no address but the first, so the site mails nobody else', () => {
    expect(db.select().from(users).all().filter(user => user.emailConfirmedAt !== null).map(user => user.email)).toEqual([me.email])
  })
})

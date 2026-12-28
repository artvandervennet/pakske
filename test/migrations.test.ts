import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { count, eq } from 'drizzle-orm'
import { openDb } from '../server/db/client'
import { linkChanges, listOwners, lists, notes, purchases, received, users, wishes } from '../server/db/schema'
import { getListView } from '../server/domain/list-view'
import { LIST_TOKEN } from '../server/domain/tokens'
import { createUser, deleteUser } from '../server/domain/users'

const all = resolve('server/db/migrations')
const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function migrationsUpTo(last: number): string {
  const dir = mkdtempSync(join(tmpdir(), 'migrations-'))
  dirs.push(dir)
  cpSync(all, dir, { recursive: true })
  const journalFile = join(dir, 'meta/_journal.json')
  const journal = JSON.parse(readFileSync(journalFile, 'utf8'))
  journal.entries = journal.entries.filter((entry: { idx: number }) => entry.idx <= last)
  writeFileSync(journalFile, JSON.stringify(journal))
  return dir
}

function oldDb(last: number) {
  const file = join(mkdtempSync(join(tmpdir(), 'db-')), 'pakske.db')
  dirs.push(file.replace(/\/pakske\.db$/, ''))
  const db = openDb(file, migrationsUpTo(last))
  // Rows are written by hand: the code of today would also fill in columns an old table doesn't have.
  const sql = db.$client
  const now = Date.now()
  const id = (result: { lastInsertRowid: number | bigint }) => Number(result.lastInsertRowid)
  return {
    file,
    close: () => sql.close(),
    user: (name: string) => id(sql.prepare(
      `INSERT INTO users (email, display_name, password_hash, created_at) VALUES (?, ?, 'not-a-real-hash', ?)`,
    ).run(`${name}@example.test`, name, now)),
    list: (userId: number, token: string) => {
      const listId = id(sql.prepare(`INSERT INTO lists (token, title, created_at) VALUES (?, 'Lijst', ?)`).run(token, now))
      sql.prepare(`INSERT INTO list_owners (list_id, user_id, added_at) VALUES (?, ?, ?)`).run(listId, userId, now)
      return listId
    },
    wish: (userId: number, listId: number, title: string) => {
      const wishId = id(sql.prepare(`INSERT INTO wishes (title, created_at, updated_at) VALUES (?, ?, ?)`).run(title, now, now))
      sql.prepare(`INSERT INTO wish_owners (wish_id, user_id, added_at) VALUES (?, ?, ?)`).run(wishId, userId, now)
      sql.prepare(`INSERT INTO list_wishes (list_id, wish_id, added_at) VALUES (?, ?, ?)`).run(listId, wishId, now)
      return wishId
    },
    alsoOn: (wishId: number, listId: number, joinOrder: number, userId?: number) => {
      sql.prepare(`INSERT INTO list_wishes (list_id, wish_id, added_at, join_order) VALUES (?, ?, ?, ?)`).run(listId, wishId, now, joinOrder)
      if (userId !== undefined) sql.prepare(`INSERT INTO wish_owners (wish_id, user_id, added_at) VALUES (?, ?, ?)`).run(wishId, userId, now)
    },
    purchase: (wishId: number, userId: number) => {
      sql.prepare(`INSERT INTO purchases (wish_id, user_id, quantity, created_at, updated_at) VALUES (?, ?, 1, ?, ?)`).run(wishId, userId, now, now)
    },
    note: (wishId: number, userId: number, body: string) => {
      sql.prepare(`INSERT INTO notes (id, wish_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)`).run(`note-${wishId}-${userId}`, wishId, userId, body, now)
    },
    link: (wishId: number, url: string) => {
      sql.prepare(`UPDATE wishes SET url = ? WHERE id = ?`).run(url, wishId)
    },
    remembered: (wishId: number, userId: number, field: string, before: string) => {
      const linkId = id(sql.prepare(`INSERT INTO wish_links (wish_id, user_id, created_at) VALUES (?, ?, ?)`).run(wishId, userId, now))
      sql.prepare(`INSERT INTO link_changes (link_id, field, before) VALUES (?, ?, ?)`).run(linkId, field, before)
      return linkId
    },
  }
}

describe('upgrading a database that has data in it', () => {
  it('keeps every account, list and purchase when the accounts table is rebuilt', () => {
    const before = oldDb(3)
    const art = before.user('art')
    const mom = before.user('mom')
    const wish = before.wish(art, before.list(art, 'A'.repeat(22)), 'Lamp')
    before.purchase(wish, mom)
    before.close()

    const after = openDb(before.file)
    expect(after.select({ n: count() }).from(users).get()!.n).toBe(2)
    expect(after.select({ n: count() }).from(listOwners).where(eq(listOwners.userId, art)).get()!.n).toBe(1)
    expect(after.select({ n: count() }).from(purchases).get()!.n).toBe(1)
    expect(after.select().from(users).where(eq(users.id, art)).get()).toMatchObject({ passwordHash: 'not-a-real-hash', googleSub: null })
    expect(after.$client.pragma('foreign_keys', { simple: true })).toBe(1)
  })

  it('gives an account that owns no list its first one, and leaves the others as they were', () => {
    const before = oldDb(5)
    const art = before.user('art')
    const mom = before.user('mom')
    before.list(art, 'A'.repeat(22))
    before.close()

    const after = openDb(before.file)
    const listsOf = (userId: number) => after.select({ token: lists.token, title: lists.title }).from(listOwners)
      .innerJoin(lists, eq(lists.id, listOwners.listId)).where(eq(listOwners.userId, userId)).all()
    expect(listsOf(art)).toEqual([{ token: 'A'.repeat(22), title: 'Lijst' }])
    const [first, ...more] = listsOf(mom)
    expect(more).toEqual([])
    expect(first!.title).toBe('Verlanglijst')
    expect(first!.token).toMatch(LIST_TOKEN)
    expect(getListView(after, first!.token, mom)).toMatchObject({ viewerOwnsList: true, wishes: [] })
  })

  it('moves a wish\'s one link, and what an undo remembers of it, to the list of links', () => {
    const before = oldDb(6)
    const art = before.user('art')
    const lot = before.user('lot')
    const mom = before.user('mom')
    const list = before.list(art, 'A'.repeat(22))
    const lamp = before.wish(art, list, 'Lamp')
    before.link(lamp, 'https://example.test/lamp?kleur=rood&maat=3')
    const book = before.wish(art, list, 'Boek')
    const vase = before.wish(art, list, 'Vaas')
    before.link(vase, 'https://example.test/vaas')
    const hadLink = before.remembered(lamp, lot, 'url', JSON.stringify('https://example.test/"oude" lamp'))
    const hadNone = before.remembered(book, mom, 'url', 'null')
    const renamed = before.remembered(vase, lot, 'title', JSON.stringify('Pot'))
    before.close()

    const after = openDb(before.file)
    const urlsOf = (wishId: number) => after.select({ urls: wishes.urls }).from(wishes).where(eq(wishes.id, wishId)).get()!.urls
    expect(urlsOf(lamp)).toEqual(['https://example.test/lamp?kleur=rood&maat=3'])
    expect(urlsOf(book)).toBeNull()
    expect(urlsOf(vase)).toEqual(['https://example.test/vaas'])
    expect(after.$client.prepare(`SELECT name FROM pragma_table_info('wishes')`).all().map(column => (column as { name: string }).name)).not.toContain('url')

    const rememberedBy = (linkId: number) => after.select({ field: linkChanges.field, before: linkChanges.before }).from(linkChanges)
      .where(eq(linkChanges.linkId, linkId)).all().map(row => ({ field: row.field, before: JSON.parse(row.before) }))
    expect(rememberedBy(hadLink)).toEqual([{ field: 'urls', before: ['https://example.test/"oude" lamp'] }])
    expect(rememberedBy(hadNone)).toEqual([{ field: 'urls', before: [] }])
    expect(rememberedBy(renamed)).toEqual([{ field: 'title', before: 'Pot' }])
    expect(getListView(after, 'A'.repeat(22), null)!.wishes.map(wish => wish.urls)).toEqual([
      ['https://example.test/lamp?kleur=rood&maat=3'], [], ['https://example.test/vaas'],
    ])
  })

  it('turns an owner\'s tick on their own wish into something they got, and leaves a gift from before it was theirs', () => {
    const before = oldDb(26)
    const art = before.user('art')
    const mom = before.user('mom')
    const lamp = before.wish(art, before.list(art, 'A'.repeat(22)), 'Lamp')
    before.purchase(lamp, art)
    before.purchase(lamp, mom)
    before.close()

    // Mom became an owner of it a day after she ticked it.
    const between = openDb(before.file, migrationsUpTo(26))
    between.$client.prepare(`INSERT INTO wish_owners (wish_id, user_id, added_at) VALUES (?, ?, ?)`).run(lamp, mom, Date.now() + 86_400_000)
    between.$client.close()

    const after = openDb(before.file)
    expect(after.select({ userId: purchases.userId }).from(purchases).all()).toEqual([{ userId: mom }])
    expect(after.select().from(received).get()!.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(after.select().from(received).all()).toMatchObject([{ userId: art, wishId: lamp, title: 'Lamp', quantity: 1, receivedOn: null, fromUserId: null, fromName: null, useBy: null }])
    expect(after.$client.pragma('foreign_key_check')).toEqual([])
  })

  it('mails and tells nothing from before, and gives the owners of a linked wish what one of them got', () => {
    const before = oldDb(32)
    const [art, lot, mom] = [before.user('art'), before.user('lot'), before.user('mom')]
    const [A, L] = [before.list(art, 'A'.repeat(22)), before.list(lot, 'L'.repeat(22))]
    const [lamp, vase, both] = ['Lamp', 'Vaas', 'Bord'].map(title => before.wish(art, A, title))
    for (const id of [lamp!, both!]) before.alsoOn(id, L, 1, lot)
    before.purchase(vase!, mom)
    before.close()
    const between = openDb(before.file, migrationsUpTo(32))
    const run = (sql: string, ...values: (string | number)[]) => between.$client.prepare(sql).run(...values)
    run(`UPDATE wishes SET deleted_at = 1 WHERE id = ?`, vase!)
    run(`UPDATE users SET changelog_mailed_to = '1.10.0' WHERE id = ?`, art)
    run(`INSERT INTO notices (id, user_id, kind, actor_id, title, created_at) VALUES ('a', ?, 'list_shown', ?, 'x', 1), ('b', ?, 'list_removed', ?, 'x', 1)`, art, lot, art, lot)
    const got = `INSERT INTO received (id, user_id, wish_id, title, from_name, use_by, created_at) VALUES (?, ?, ?, 'x', 'Oma', ?, 1)`
    run(got, 'one', lot, lamp!, '2020-01-01')
    run(got, 'two', art, both!, '2999-01-01')
    run(got, 'three', lot, both!, '2999-01-01')
    between.$client.close()

    const after = openDb(before.file)
    const q = (sql: string) => after.$client.prepare(sql).all()
    expect(q(`SELECT id, mailed_at IS NOT NULL AS mailed FROM notices`)).toEqual([{ id: 'a', mailed: 1 }, { id: 'b', mailed: 1 }])
    expect(q(`SELECT DISTINCT changelog_mailed_to AS v FROM users ORDER BY v`)).toEqual([{ v: null }, { v: '1.12.0' }])
    expect(q(`SELECT gone_told_at > 1 AS told FROM purchases`)).toEqual([{ told: 1 }])
    const rows = after.select().from(received).all()
    expect(rows).toHaveLength(4)
    const copy = rows.find(row => row.userId === art && row.wishId === lamp)!
    expect(copy.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(copy).toMatchObject({ fromName: 'Oma', useBy: '2020-01-01', remindedFor: '2020-01-01', twin: rows.find(row => row.id === 'one')!.twin })
    expect(rows.find(row => row.id === 'two')).toMatchObject({ remindedFor: null, twin: rows.find(row => row.id === 'three')!.twin })
    expect(after.$client.pragma('foreign_key_check')).toEqual([])
  })

  it('turns the yearly reminder on for who has an account, and off for who comes after', () => {
    const before = oldDb(29)
    const art = before.user('art')
    before.close()
    const after = openDb(before.file)
    createUser(after, { email: 'new@example.test', displayName: 'New', passwordHash: null })
    expect(after.select({ id: users.id, holidayMail: users.holidayMail, locale: users.locale }).from(users).orderBy(users.id).all())
      .toEqual([{ id: art, holidayMail: 'before', locale: 'nl' }, { id: art + 1, holidayMail: 'off', locale: 'nl' }])
  })

  it('keeps every note when the notes table is rebuilt, and from then on a note outlives its writer', () => {
    const before = oldDb(7)
    const art = before.user('art')
    const mom = before.user('mom')
    const lot = before.user('lot')
    const lamp = before.wish(art, before.list(art, 'A'.repeat(22)), 'Lamp')
    before.note(lamp, mom, 'Ik haal hem zaterdag.')
    before.note(lamp, lot, 'Ik doe mee.')
    before.close()

    const after = openDb(before.file)
    const written = () => after.select({ userId: notes.userId, body: notes.body }).from(notes).orderBy(notes.userId).all()
    expect(written()).toEqual([{ userId: mom, body: 'Ik haal hem zaterdag.' }, { userId: lot, body: 'Ik doe mee.' }])
    deleteUser(after, mom)
    expect(written()).toEqual([{ userId: null, body: 'Ik haal hem zaterdag.' }, { userId: lot, body: 'Ik doe mee.' }])
    expect(after.$client.pragma('foreign_key_check')).toEqual([])
  })

  it('keeps showing who shares a wish, and names no lists, for links from before that was a choice', () => {
    const before = oldDb(26)
    const art = before.user('art')
    const lot = before.user('lot')
    const [A, B, L] = ['A', 'B', 'L'].map(letter => letter.repeat(22)) as [string, string, string]
    const lamp = before.wish(art, before.list(art, A), 'Lamp')
    before.alsoOn(lamp, before.list(art, B), 1)
    before.alsoOn(lamp, before.list(lot, L), 2, lot)
    before.close()
    const after = openDb(before.file)
    expect(getListView(after, A, null)!.wishes).toMatchObject([{ sharedWith: ['lot'], alsoOn: [] }])
  })
})

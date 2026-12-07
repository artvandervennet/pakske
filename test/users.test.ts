import { describe, expect, it } from 'vitest'
import { lists } from '../server/db/schema'
import { acceptFriendLink, listFriends, makeFriendLink } from '../server/domain/friends'
import { acceptInvite, listInviteLink } from '../server/domain/invites'
import { getListView } from '../server/domain/list-view'
import { listMyLists, listOwnedLists } from '../server/domain/lists'
import { listNotices } from '../server/domain/notices'
import { createUser, deleteUser, findUserByEmail, findUserById, localeOfPath, sessionBelongsTo, setPicture, updateProfile } from '../server/domain/users'
import { sessionUserOf } from '../server/utils/http'
import { addUser, codeOf, makeDb } from './helpers'

const listTitles = (db: ReturnType<typeof makeDb>, userId: number) => listMyLists(db, userId).lists.map(list => list.title)

describe('accounts', () => {
  it('stores a new account and finds it by email', () => {
    const db = makeDb()
    const user = addUser(db, 'art')
    expect(findUserByEmail(db, 'art@example.test')?.id).toBe(user.id)
  })

  it('starts every account with one list, named in the language it was made in', () => {
    const db = makeDb()
    const art = createUser(db, { email: 'art@example.test', displayName: 'Art', passwordHash: null })
    expect(listTitles(db, art.id)).toEqual(['Verlanglijst'])
    const sis = createUser(db, { email: 'sis@example.test', displayName: 'Sis', passwordHash: null }, { locale: 'en' })
    expect(listTitles(db, sis.id)).toEqual(['Wishlist'])
  })

  it('makes no list when the account is refused', () => {
    const db = makeDb()
    createUser(db, { email: 'art@example.test', displayName: 'Art', passwordHash: null })
    expect(codeOf(() => createUser(db, { email: 'art@example.test', displayName: 'Other', passwordHash: 'x' }))).toBe('email_taken')
    expect(codeOf(() => createUser(db, { email: 'b@example.test', displayName: 'B', passwordHash: 'x' }, { maxUsers: 1 }))).toBe('registration_closed')
    expect(db.select().from(lists).all()).toHaveLength(1)
  })

  it('reads the language of a page from its path: English under /en, Dutch everywhere else', () => {
    for (const path of ['/en', '/en/', '/en/register', '/en?next=%2F', '/en/login?next=/l/abc#wish-3']) expect(localeOfPath(path), path).toBe('en')
    for (const path of ['/', '/login', '/register?next=/en', '/envelop', '/l/en']) expect(localeOfPath(path), path).toBe('nl')
  })

  it('refuses a second account with the same email', () => {
    const db = makeDb()
    addUser(db, 'art')
    const again = () => createUser(db, { email: 'art@example.test', displayName: 'Other', passwordHash: 'x' })
    expect(codeOf(again)).toBe('email_taken')
  })

  it('closes registration when the account limit is reached', () => {
    const db = makeDb()
    addUser(db, 'art')
    const overLimit = () => createUser(db, { email: 'b@example.test', displayName: 'B', passwordHash: 'x' }, { maxUsers: 1 })
    expect(codeOf(overLimit)).toBe('registration_closed')
  })

  describe('whether a login cookie still belongs to an account', () => {
    const account = { id: 7, createdAt: new Date(1_700_000_000_000) }

    it('does when the id and the moment the account was made both match', () => {
      expect(sessionBelongsTo({ id: 7, createdAt: 1_700_000_000_000 }, account)).toBe(true)
    })

    it('does not when the id was given to a newer account, say after a restore', () => {
      expect(sessionBelongsTo({ id: 7, createdAt: 1_600_000_000_000 }, account)).toBe(false)
    })

    it('does not when the account is gone', () => {
      expect(sessionBelongsTo({ id: 7, createdAt: 1_700_000_000_000 }, undefined)).toBe(false)
    })

    it('does not for a cookie made before the moment was stored in it', () => {
      expect(sessionBelongsTo({ id: 7 }, account)).toBe(false)
    })
  })

  it('changes the display name', () => {
    const db = makeDb()
    const user = addUser(db, 'art')
    expect(updateProfile(db, user.id, { displayName: 'Art V.' })).toMatchObject({ id: user.id, displayName: 'Art V.' })
    expect(findUserByEmail(db, 'art@example.test')?.displayName).toBe('Art V.')
  })

  it('gives with the name unless the person says otherwise, and changes only what is sent', () => {
    const db = makeDb()
    const user = addUser(db, 'art')
    expect(user.anonymousDefault).toBe(false)
    expect(updateProfile(db, user.id, { anonymousDefault: true })).toMatchObject({ displayName: 'Art', anonymousDefault: true })
    expect(updateProfile(db, user.id, { displayName: 'Art V.' })).toMatchObject({ displayName: 'Art V.', anonymousDefault: true })
    expect(findUserByEmail(db, 'art@example.test')).toMatchObject({ displayName: 'Art V.', anonymousDefault: true })
  })

  it('puts the account in the login cookie with what the pages need of it', () => {
    const db = makeDb()
    const user = updateProfile(db, addUser(db, 'art').id, { anonymousDefault: true })
    expect(sessionUserOf(user)).toEqual({ id: user.id, displayName: 'Art', anonymousDefault: true, currency: 'EUR', createdAt: user.createdAt.getTime() })
  })
})

describe('a profile picture', () => {
  it('is set, replaced and taken away, each time handing back the file it leaves behind', () => {
    const db = makeDb()
    const art = createUser(db, { email: 'art@example.test', displayName: 'Art', passwordHash: null })
    expect(findUserById(db, art.id)!.imageFile).toBeNull()
    expect(setPicture(db, art.id, 'a'.repeat(32) + '.jpg')).toEqual({ unused: [] })
    expect(findUserById(db, art.id)!.imageFile).toBe('a'.repeat(32) + '.jpg')
    expect(setPicture(db, art.id, 'b'.repeat(32) + '.jpg')).toEqual({ unused: ['a'.repeat(32) + '.jpg'] })
    expect(setPicture(db, art.id, null)).toEqual({ unused: ['b'.repeat(32) + '.jpg'] })
    expect(setPicture(db, art.id, null)).toEqual({ unused: [] })
  })

  it('goes with the account', () => {
    const db = makeDb()
    const art = createUser(db, { email: 'art@example.test', displayName: 'Art', passwordHash: null })
    setPicture(db, art.id, 'c'.repeat(32) + '.jpg')
    expect(deleteUser(db, art.id).unused).toContain('c'.repeat(32) + '.jpg')
  })

  it('is shown to a friend, and to nobody through a list', () => {
    const db = makeDb()
    const art = createUser(db, { email: 'art@example.test', displayName: 'Art', passwordHash: null })
    const mom = createUser(db, { email: 'mom@example.test', displayName: 'Mom', passwordHash: null })
    setPicture(db, art.id, 'd'.repeat(32) + '.jpg')
    acceptFriendLink(db, mom.id, makeFriendLink(db, art.id).token)
    expect(listFriends(db, mom.id)).toMatchObject([{ name: 'Art', picture: `/uploads/${'d'.repeat(32)}.jpg` }])
    expect(listFriends(db, art.id)).toMatchObject([{ name: 'Mom', picture: null }])
    const token = listOwnedLists(db, art.id)[0]!.token
    expect(JSON.stringify(getListView(db, token, mom.id))).not.toContain('d'.repeat(32))
    expect(JSON.stringify(getListView(db, token, null))).not.toContain('d'.repeat(32))
  })
})

describe('a notice', () => {
  it('carries its sender\'s picture for a friend, and for nobody else', () => {
    const db = makeDb()
    const art = createUser(db, { email: 'art@example.test', displayName: 'Art', passwordHash: null })
    const mom = createUser(db, { email: 'mom@example.test', displayName: 'Mom', passwordHash: null })
    const sis = createUser(db, { email: 'sis@example.test', displayName: 'Sis', passwordHash: null })
    setPicture(db, mom.id, 'e'.repeat(32) + '.jpg')
    setPicture(db, sis.id, 'f'.repeat(32) + '.jpg')
    acceptFriendLink(db, mom.id, makeFriendLink(db, art.id).token)
    // Art is told Mom used his link: they are friends now, so her picture comes along.
    expect(listNotices(db, art.id)).toMatchObject([{ kind: 'friend_link_used', actor: 'Mom', picture: `/uploads/${'e'.repeat(32)}.jpg` }])
    // Sis joins his list through its invitation: no friend, so no picture.
    const token = listOwnedLists(db, art.id)[0]!.token
    acceptInvite(db, sis.id, listInviteLink(db, art.id, token).invite, null)
    expect(listNotices(db, art.id).find(notice => notice.kind === 'list_joined')).toMatchObject({ actor: 'Sis', picture: null })
  })
})

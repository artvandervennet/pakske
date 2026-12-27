import { readFileSync } from 'node:fs'
import { and, eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import type { Db } from '../server/db/client'
import { friendRequests, santaGroups, santaMembers } from '../server/db/schema'
import { answerRequest, askFriend, setShownTo } from '../server/domain/friends'
import { getListView } from '../server/domain/list-view'
import { deleteList } from '../server/domain/lists'
import { addOwnGift, listOwnGifts } from '../server/domain/own-gifts'
import { listGivenTo, removePurchase, setPurchase } from '../server/domain/purchases'
import { createGroup, drawNames, joinGroup } from '../server/domain/santa'
import { addToFindName, deleteToFindName, listToFind, putBackToFind, takeOffToFind, TO_FIND_NAMES_MAX } from '../server/domain/to-find'
import { linkWish } from '../server/domain/sharing'
import { deleteUser } from '../server/domain/users'
import { rememberList } from '../server/domain/visits'
import { toFindNameInput } from '../shared/schemas/input'
import { addList, addOwner, addUser, addWishTo, codeOf, makeDb } from './helpers'

function setup() {
  const db = makeDb()
  const art = addUser(db, 'art')
  const mom = addUser(db, 'mom')
  const sis = addUser(db, 'sis')
  return { db, art, mom, sis }
}

const toFind = (db: Db, userId: number) => listToFind(db, userId, listGivenTo(db, userId), listOwnGifts(db, userId))
const left = (db: Db, userId: number) => toFind(db, userId).people.map(person => person.name)

function befriend(db: Db, asker: number, owner: number, token: string) {
  rememberList(db, asker, token)
  askFriend(db, asker, token, owner)
  const request = db.select().from(friendRequests).where(eq(friendRequests.fromUser, asker)).get()!
  answerRequest(db, owner, request.id, true)
}

function draw(db: Db, token: string, giver: number, receiver: number) {
  const group = db.select().from(santaGroups).where(eq(santaGroups.token, token)).get()!
  db.update(santaGroups).set({ drawnAt: new Date() }).where(eq(santaGroups.id, group.id)).run()
  db.update(santaMembers).set({ givesTo: receiver }).where(and(eq(santaMembers.groupId, group.id), eq(santaMembers.userId, giver))).run()
}

describe('who someone still looks for a present for', () => {
  it('is nobody for someone with nothing on their page', () => {
    const { db, mom } = setup()
    expect(toFind(db, mom.id)).toEqual({ people: [], skipped: [] })
  })

  it('has the owners of a list they opened, with that list, and never themselves or their own lists', () => {
    const { db, art, mom, sis } = setup()
    const token = addList(db, art.id, 'Kerst')
    addOwner(db, token, sis.id)
    const moms = addList(db, mom.id, 'Van Mom')
    rememberList(db, mom.id, token)
    rememberList(db, mom.id, moms)
    expect(toFind(db, mom.id)).toEqual({
      people: [
        { kind: 'person', id: art.id, name: 'Art', lists: [{ token, title: 'Kerst' }] },
        { kind: 'person', id: sis.id, name: 'Sis', lists: [{ token, title: 'Kerst' }] },
      ],
      skipped: [],
    })
    expect(left(db, art.id)).toEqual([])
    expect(left(db, sis.id)).toEqual([])
  })

  it('says nothing of someone who shares the ticked wish in secret', () => {
    const { db, art, mom, sis } = setup()
    const token = addList(db, art.id, 'Kerst')
    const game = addWishTo(db, art.id, token, 'Bordspel')
    const hers = addList(db, sis.id, 'Van Sis')
    rememberList(db, mom.id, hers)
    rememberList(db, mom.id, token)
    linkWish(db, sis.id, token, game.id, { list: hers }, { hidden: true })
    rememberList(db, mom.id, token)
    setPurchase(db, token, game.id, mom.id, 1)
    const [group, ...more] = listGivenTo(db, mom.id)
    expect(more).toEqual([])
    expect(group!.names).toHaveLength(1)
    expect(left(db, mom.id)).toHaveLength(1)
  })

  it('leaves out a list they share with its owner: that one is their own', () => {
    const { db, art, mom } = setup()
    const token = addList(db, art.id)
    rememberList(db, mom.id, token)
    addOwner(db, token, mom.id)
    expect(left(db, mom.id)).toEqual([])
  })

  it('has someone once, with every list of theirs, the last one opened first', () => {
    const { db, art, mom } = setup()
    const kerst = addList(db, art.id, 'Kerst')
    const jarig = addList(db, art.id, 'Jarig')
    rememberList(db, mom.id, kerst)
    rememberList(db, mom.id, jarig)
    const [person] = toFind(db, mom.id).people
    expect(person).toMatchObject({ name: 'Art' })
    expect(person!.kind === 'person' && person!.lists.map(list => list.title).sort()).toEqual(['Jarig', 'Kerst'])
    expect(toFind(db, mom.id).people).toHaveLength(1)
  })

  it('lets go of someone whose list is deleted', () => {
    const { db, art, mom } = setup()
    const token = addList(db, art.id)
    rememberList(db, mom.id, token)
    deleteList(db, art.id, token)
    expect(left(db, mom.id)).toEqual([])
  })

  it('has the owners of a list a friend shows them', () => {
    const { db, art, mom } = setup()
    const first = addList(db, art.id, 'Eerste')
    const second = addList(db, art.id, 'Tweede')
    befriend(db, mom.id, art.id, first)
    setShownTo(db, art.id, second, [mom.id])
    const [person] = toFind(db, mom.id).people
    expect(person!.kind === 'person' && person!.lists.map(list => list.title).sort()).toEqual(['Eerste', 'Tweede'])
  })

  it('has whom they drew in a Secret Santa, also without a list, and not the group\'s other members', () => {
    const { db, art, mom, sis } = setup()
    const zus = addList(db, sis.id, 'Van Sis')
    const bert = addUser(db, 'bert')
    rememberList(db, mom.id, addList(db, bert.id, 'Van Bert'))
    const group = createGroup(db, art.id, 'Familie', null).token
    joinGroup(db, mom.id, group, null)
    joinGroup(db, sis.id, group, zus)
    rememberList(db, mom.id, zus)
    expect(left(db, mom.id)).toEqual(['Bert'])
    draw(db, group, mom.id, art.id)
    expect(toFind(db, mom.id).people).toEqual([
      { kind: 'person', id: art.id, name: 'Art', lists: [] },
      { kind: 'person', id: bert.id, name: 'Bert', lists: [expect.objectContaining({ title: 'Van Bert' })] },
    ])
    expect(left(db, art.id)).toEqual([])
  })

  it('has the one they drew with the list that person put in the group, once, and among the others by name', () => {
    const { db, art, mom, sis } = setup()
    const zus = addList(db, sis.id, 'Van Sis')
    rememberList(db, mom.id, addList(db, art.id, 'Van Art'))
    const group = createGroup(db, art.id, 'Familie', null).token
    joinGroup(db, mom.id, group, null)
    joinGroup(db, sis.id, group, zus)
    draw(db, group, mom.id, sis.id)
    rememberList(db, mom.id, zus)
    expect(toFind(db, mom.id).people).toEqual([
      { kind: 'person', id: art.id, name: 'Art', lists: [expect.objectContaining({ title: 'Van Art' })] },
      { kind: 'person', id: sis.id, name: 'Sis', lists: [{ token: zus, title: 'Van Sis' }] },
    ])
  })

  it('draws real names the same way', () => {
    const { db, art, mom, sis } = setup()
    const group = createGroup(db, art.id, 'Familie', null).token
    joinGroup(db, mom.id, group, null)
    joinGroup(db, sis.id, group, null)
    drawNames(db, art.id, group)
    for (const user of [art, mom, sis]) expect(toFind(db, user.id).people).toHaveLength(1)
  })
})

describe('someone they give something to already', () => {
  it('is done at a tick on their list, and back when the tick is', () => {
    const { db, art, mom } = setup()
    const token = addList(db, art.id)
    const book = addWishTo(db, art.id, token, 'Boek')
    rememberList(db, mom.id, token)
    setPurchase(db, token, book.id, mom.id, 1)
    expect(left(db, mom.id)).toEqual([])
    removePurchase(db, token, book.id, mom.id)
    expect(left(db, mom.id)).toEqual(['Art'])
  })

  it('is everyone a list is for, when the tick is on a list of several people', () => {
    const { db, art, mom, sis } = setup()
    const token = addList(db, art.id)
    addOwner(db, token, sis.id)
    const book = addWishTo(db, art.id, token, 'Boek')
    rememberList(db, mom.id, token)
    setPurchase(db, token, book.id, mom.id, 1)
    expect(left(db, mom.id)).toEqual([])
  })

  it('is the account the tick is for, not someone else with that name', () => {
    const { db, art, mom } = setup()
    const namesake = addUser(db, 'art2')
    db.run(`update users set display_name = 'Art' where id = ${namesake.id}`)
    const token = addList(db, art.id)
    const other = addList(db, namesake.id, 'Van de andere Art')
    const book = addWishTo(db, art.id, token, 'Boek')
    rememberList(db, mom.id, token)
    rememberList(db, mom.id, other)
    setPurchase(db, token, book.id, mom.id, 1)
    expect(toFind(db, mom.id).people).toEqual([expect.objectContaining({ id: namesake.id, name: 'Art' })])
  })

  it('is done at a gift written down for their name, whatever the capitals and accents', () => {
    const { db, art, mom } = setup()
    db.run(`update users set display_name = 'André' where id = ${art.id}`)
    rememberList(db, mom.id, addList(db, art.id))
    expect(left(db, mom.id)).toEqual(['André'])
    addOwnGift(db, mom.id, { title: 'Sjaal', forName: ' andre', inHand: false })
    expect(left(db, mom.id)).toEqual([])
  })
})

describe('a name they add themselves', () => {
  it('is listed among the others by name, until something is written down for it', () => {
    const { db, art, mom } = setup()
    rememberList(db, mom.id, addList(db, art.id))
    const oma = addToFindName(db, mom.id, 'Oma')
    addToFindName(db, mom.id, 'Zoë')
    expect(toFind(db, mom.id).people.map(person => [person.kind, person.name])).toEqual([['person', 'Art'], ['name', 'Oma'], ['name', 'Zoë']])
    expect(toFind(db, mom.id).people[1]).toEqual({ kind: 'name', id: oma.id, name: 'Oma' })
    addOwnGift(db, mom.id, { title: 'Sjaal', forName: 'oma', inHand: true })
    expect(left(db, mom.id)).toEqual(['Art', 'Zoë'])
  })

  it('is kept once, whatever the capitals and accents, and needs a name', () => {
    const { db, mom } = setup()
    const first = addToFindName(db, mom.id, 'Zoë')
    expect(addToFindName(db, mom.id, 'zoe')).toEqual(first)
    expect(left(db, mom.id)).toEqual(['Zoë'])
    expect(toFindNameInput.parse({ name: ' Oma ' })).toEqual({ name: 'Oma' })
    expect(toFindNameInput.safeParse({ name: ' ' }).success).toBe(false)
    expect(toFindNameInput.safeParse({ name: 'x'.repeat(61) }).success).toBe(false)
  })

  it('shows once while a person with that name is listed, and is done when they tick something for that name', () => {
    const { db, art, mom } = setup()
    const token = addList(db, art.id)
    const book = addWishTo(db, art.id, token, 'Boek')
    rememberList(db, mom.id, token)
    addToFindName(db, mom.id, 'art')
    expect(toFind(db, mom.id).people.map(person => person.kind)).toEqual(['person'])
    setPurchase(db, token, book.id, mom.id, 1)
    expect(left(db, mom.id)).toEqual([])
  })

  it('is deleted by whoever added it, and is nobody else\'s to see or delete', () => {
    const { db, art, mom } = setup()
    const oma = addToFindName(db, mom.id, 'Oma')
    expect(left(db, art.id)).toEqual([])
    expect(codeOf(() => deleteToFindName(db, art.id, oma.id))).toBe('not_found')
    deleteToFindName(db, mom.id, oma.id)
    expect(left(db, mom.id)).toEqual([])
    expect(codeOf(() => deleteToFindName(db, mom.id, oma.id))).toBe('not_found')
  })

  it(`stops at ${TO_FIND_NAMES_MAX}`, () => {
    const { db, mom } = setup()
    for (let n = 0; n < TO_FIND_NAMES_MAX; n++) addToFindName(db, mom.id, `Naam ${n}`)
    expect(codeOf(() => addToFindName(db, mom.id, 'Nog iemand'))).toBe('person_limit')
    expect(addToFindName(db, mom.id, 'naam 3')).toMatchObject({ name: 'Naam 3' })
  })
})

describe('taking someone off', () => {
  it('leaves them out and names them, until they are put back', () => {
    const { db, art, mom, sis } = setup()
    rememberList(db, mom.id, addList(db, art.id))
    rememberList(db, mom.id, addList(db, sis.id))
    takeOffToFind(db, mom.id, art.id)
    takeOffToFind(db, mom.id, art.id)
    expect(toFind(db, mom.id)).toMatchObject({ people: [{ name: 'Sis' }], skipped: [{ id: art.id, name: 'Art' }] })
    putBackToFind(db, mom.id, art.id)
    expect(toFind(db, mom.id)).toMatchObject({ people: [{ name: 'Art' }, { name: 'Sis' }], skipped: [] })
  })

  it('puts one person back and leaves the others off', () => {
    const { db, art, mom, sis } = setup()
    rememberList(db, mom.id, addList(db, art.id))
    rememberList(db, mom.id, addList(db, sis.id))
    takeOffToFind(db, mom.id, sis.id)
    takeOffToFind(db, mom.id, art.id)
    expect(toFind(db, mom.id).skipped).toEqual([{ id: art.id, name: 'Art' }, { id: sis.id, name: 'Sis' }])
    putBackToFind(db, mom.id, art.id)
    expect(toFind(db, mom.id)).toMatchObject({ people: [{ name: 'Art' }], skipped: [{ id: sis.id, name: 'Sis' }] })
  })

  it('changes nothing when someone is put back who wasn\'t taken off, or who doesn\'t exist', () => {
    const { db, art, mom, sis } = setup()
    rememberList(db, mom.id, addList(db, art.id))
    takeOffToFind(db, mom.id, art.id)
    const before = toFind(db, mom.id)
    putBackToFind(db, mom.id, sis.id)
    putBackToFind(db, mom.id, 9999)
    expect(toFind(db, mom.id)).toEqual(before)
  })

  it('puts back for the one who asks alone', () => {
    const { db, art, mom, sis } = setup()
    const token = addList(db, art.id)
    rememberList(db, mom.id, token)
    rememberList(db, sis.id, token)
    takeOffToFind(db, mom.id, art.id)
    takeOffToFind(db, sis.id, art.id)
    putBackToFind(db, mom.id, art.id)
    expect(left(db, mom.id)).toEqual(['Art'])
    expect(toFind(db, sis.id)).toMatchObject({ people: [], skipped: [{ id: art.id, name: 'Art' }] })
  })

  it('follows taking off, putting back and taking off again', () => {
    const { db, art, mom } = setup()
    rememberList(db, mom.id, addList(db, art.id))
    takeOffToFind(db, mom.id, art.id)
    putBackToFind(db, mom.id, art.id)
    expect(left(db, mom.id)).toEqual(['Art'])
    takeOffToFind(db, mom.id, art.id)
    expect(toFind(db, mom.id)).toEqual({ people: [], skipped: [{ id: art.id, name: 'Art' }] })
  })

  it('doesn\'t name someone whose gift they wrote down meanwhile', () => {
    const { db, art, mom } = setup()
    rememberList(db, mom.id, addList(db, art.id))
    takeOffToFind(db, mom.id, art.id)
    addOwnGift(db, mom.id, { title: 'Kaart', forName: 'art', inHand: true })
    expect(toFind(db, mom.id)).toEqual({ people: [], skipped: [] })
  })

  it('doesn\'t name someone they give something to meanwhile', () => {
    const { db, art, mom } = setup()
    const token = addList(db, art.id)
    const book = addWishTo(db, art.id, token, 'Boek')
    rememberList(db, mom.id, token)
    takeOffToFind(db, mom.id, art.id)
    setPurchase(db, token, book.id, mom.id, 1)
    expect(toFind(db, mom.id)).toEqual({ people: [], skipped: [] })
  })

  it('is refused for someone who isn\'t on their page, the same way as for an account that doesn\'t exist', () => {
    const { db, mom, sis } = setup()
    expect(codeOf(() => takeOffToFind(db, mom.id, sis.id))).toBe('not_found')
    expect(codeOf(() => takeOffToFind(db, mom.id, 9999))).toBe('not_found')
    expect(codeOf(() => takeOffToFind(db, mom.id, mom.id))).toBe('not_found')
    expect(db.all('select * from to_find_skips')).toEqual([])
  })

  it('is each person\'s own: it changes nothing for the one taken off, or for anyone else', () => {
    const { db, art, mom, sis } = setup()
    const token = addList(db, art.id)
    addWishTo(db, art.id, token, 'Boek')
    rememberList(db, mom.id, token)
    rememberList(db, sis.id, token)
    const before = [getListView(db, token, art.id), getListView(db, token, sis.id), getListView(db, token, null), toFind(db, art.id), toFind(db, sis.id)]
    takeOffToFind(db, mom.id, art.id)
    addToFindName(db, mom.id, 'Art')
    expect([getListView(db, token, art.id), getListView(db, token, sis.id), getListView(db, token, null), toFind(db, art.id), toFind(db, sis.id)]).toEqual(before)
  })
})

describe('what is kept for it', () => {
  it('goes with the account of whoever kept it, and with the account of someone taken off', () => {
    const { db, art, mom, sis } = setup()
    rememberList(db, mom.id, addList(db, art.id))
    rememberList(db, sis.id, addList(db, art.id, 'Jarig'))
    addToFindName(db, mom.id, 'Oma')
    takeOffToFind(db, mom.id, art.id)
    takeOffToFind(db, sis.id, art.id)
    deleteUser(db, mom.id)
    expect(db.all('select * from to_find_names')).toEqual([])
    expect(db.all('select user_id from to_find_skips')).toEqual([{ user_id: sis.id }])
    deleteUser(db, art.id)
    expect(db.all('select * from to_find_skips')).toEqual([])
  })

  it('never reads what anyone ticked or wrote on a list', () => {
    expect(readFileSync('server/domain/to-find.ts', 'utf8')).not.toMatch(/purchases|notes/i)
  })
})

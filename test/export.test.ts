import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { friendRequests } from '../server/db/schema'
import { exportAccount } from '../server/domain/export'
import { answerRequest, askFriend, setShownTo } from '../server/domain/friends'
import { changeList } from '../server/domain/lists'
import { sendMessage } from '../server/domain/messages'
import { addNote } from '../server/domain/notes'
import { addIdea } from '../server/domain/ideas'
import { addOwnGift } from '../server/domain/own-gifts'
import { setInHand, setPurchase } from '../server/domain/purchases'
import { createGroup, drawNames, joinGroup } from '../server/domain/santa'
import { addToFindName, takeOffToFind } from '../server/domain/to-find'
import { setPicture } from '../server/domain/users'
import { addSection } from '../server/domain/sections'
import { rememberList } from '../server/domain/visits'
import { addWish, setWishImage, updateWish } from '../server/domain/wishes'
import { wishInput, wishPatchInput } from '../shared/schemas/input'
import { ideaInput } from '../shared/schemas/input'
import { addList, addUser, addWishTo, codeOf, makeDb } from './helpers'

function setup() {
  const db = makeDb()
  const art = addUser(db, 'art')
  const lotte = addUser(db, 'lotte')
  const mom = addUser(db, 'mom')
  const token = addList(db, art.id, 'Kerst')
  changeList(db, art.id, token, { note: 'Maat M.' })
  const sokken = addWishTo(db, art.id, token, 'Sokken')
  setWishImage(db, art.id, token, sokken.id, 'socks.png')
  setPicture(db, art.id, 'art.jpg')

  rememberList(db, mom.id, token)
  setPurchase(db, token, sokken.id, mom.id, 1, true)
  setInHand(db, sokken.id, mom.id, true)
  addOwnGift(db, mom.id, { title: 'Sjaal', forName: 'Oma', inHand: false })
  addIdea(db, mom.id, token, ideaInput.parse({ title: 'Muts', urls: ['https://winkel.test/muts'] }))
  addNote(db, token, sokken.id, mom.id, 'Maat 43.')
  const { thread } = sendMessage(db, mom.id, token, 'Welke kleur?')
  sendMessage(db, art.id, token, 'Blauw.', thread)

  const moms = addList(db, mom.id, 'Van Mom')
  rememberList(db, art.id, moms)
  rememberList(db, lotte.id, token)
  askFriend(db, lotte.id, token, art.id)
  const fromLotte = db.select().from(friendRequests).where(eq(friendRequests.fromUser, lotte.id)).get()!
  answerRequest(db, art.id, fromLotte.id, true)
  setShownTo(db, art.id, token, [lotte.id])
  askFriend(db, art.id, moms, mom.id)
  const fromArt = db.select().from(friendRequests).where(eq(friendRequests.fromUser, art.id)).get()!
  answerRequest(db, mom.id, fromArt.id, false)

  const group = createGroup(db, art.id, 'Familie', token).token
  joinGroup(db, lotte.id, group, null)
  joinGroup(db, mom.id, group, null)
  drawNames(db, art.id, group)

  addToFindName(db, lotte.id, 'Opa')
  takeOffToFind(db, lotte.id, art.id)
  return { db, art, lotte, mom, token }
}

describe('the copy of an account\'s data', () => {
  it('holds what a wish costs, in the currency\'s own amount', () => {
    const db = makeDb()
    const art = addUser(db, 'art')
    const token = addList(db, art.id, 'Kerst')
    const lamp = addWishTo(db, art.id, token, 'Lamp')
    addWishTo(db, art.id, token, 'Sokken')
    updateWish(db, art.id, token, lamp.id, wishPatchInput.parse({ price: { cents: 4999, currency: 'EUR' } }))
    expect(exportAccount(db, art.id).lists[0]!.wishes.map(wish => wish.price)).toEqual([{ amount: '49.99', currency: 'EUR' }, null])
  })

  it('holds what the person put on the site', () => {
    const { db, art, token } = setup()
    const copy = exportAccount(db, art.id, new Date('2026-11-20T12:00:00Z'))
    expect(copy.madeAt).toBe('2026-11-20T12:00:00.000Z')
    expect(copy.account).toMatchObject({ name: 'Art', email: 'art@example.test', picture: '/uploads/art.jpg', googleLinked: false })
    expect(copy.lists).toMatchObject([{
      title: 'Kerst',
      note: 'Maat M.',
      link: `/l/${token}`,
      sharedWith: [],
      shownToFriends: ['Lotte'],
      wishes: [{ title: 'Sokken', picture: '/uploads/socks.png', quantity: 1, hidesWhoSharesIt: false, namesYourOtherLists: false }],
    }])
    expect(copy.messages).toMatchObject([{ list: 'Kerst', asOwner: true, body: 'Blauw.' }])
    expect(copy.visitedLists).toMatchObject([{ list: 'Van Mom' }])
    expect(copy.friends).toMatchObject([{ name: 'Lotte' }])
    expect(copy.secretSanta).toMatchObject([{ group: 'Familie', list: 'Kerst' }])
    expect(['Lotte', 'Mom']).toContain(copy.secretSanta[0]!.drew)
  })

  it('names the groups of a list, and the group of each wish', () => {
    const { db, art, token } = setup()
    const clothes = addSection(db, art.id, token, { title: 'Kleren' })
    addSection(db, art.id, token, { title: 'Boeken' })
    addWish(db, art.id, token, wishInput.parse({ title: 'Trui' }), clothes.id)
    const [list] = exportAccount(db, art.id).lists
    expect(list!.groups).toEqual(['Kleren', 'Boeken'])
    expect(list!.wishes.map(wish => [wish.title, wish.group])).toEqual([['Sokken', null], ['Trui', 'Kleren']])
  })

  it('holds what the person ticked and wrote on other people\'s lists', () => {
    const { db, mom } = setup()
    const copy = exportAccount(db, mom.id)
    expect(copy.giving).toMatchObject([{ wish: 'Sokken', quantity: 1, anonymous: true, bought: true }])
    expect(copy.ownGifts).toMatchObject([{ title: 'Sjaal', for: 'Oma', bought: false }])
    expect(copy.ideas).toMatchObject([{ list: 'Kerst', title: 'Muts', links: ['https://winkel.test/muts'], picture: null, giving: false, bought: false }])
    expect(copy.notes).toMatchObject([{ wish: 'Sokken', body: 'Maat 43.' }])
    expect(copy.messages).toMatchObject([{ list: 'Kerst', asOwner: false, body: 'Welke kleur?' }])
    expect(copy.friendRequests.received).toMatchObject([{ from: 'Art', declined: true }])
  })

  it('holds whom the person still looks for a present for: the names they added and whom they took off', () => {
    const { db, lotte } = setup()
    expect(exportAccount(db, lotte.id).stillToFind).toMatchObject({ names: [{ name: 'Opa' }], takenOff: [{ name: 'Art' }] })
  })

  it('tells an owner nothing about who gives their wishes or who wrote to them', () => {
    const { db, art } = setup()
    const copy = exportAccount(db, art.id)
    const text = JSON.stringify(copy)
    expect(copy.giving).toEqual([])
    expect(copy.ownGifts).toEqual([])
    expect(copy.received).toEqual([])
    expect(copy.ideas).toEqual([])
    expect(copy.notes).toEqual([])
    expect(text).not.toContain('Sjaal')
    expect(copy.stillToFind).toEqual({ names: [], takenOff: [] })
    expect(text).not.toContain('Opa')
    expect(text).not.toContain('Maat 43.')
    expect(text).not.toContain('Welke kleur?')
  })

  it('doesn\'t say that a request the person sent was declined', () => {
    const { db, art } = setup()
    const copy = exportAccount(db, art.id)
    expect(copy.friendRequests.sent).toHaveLength(1)
    expect(Object.keys(copy.friendRequests.sent[0]!).sort()).toEqual(['sentAt', 'to'])
    expect(JSON.stringify(copy)).not.toMatch(/declin/i)
  })

  it('holds nobody else\'s email address', () => {
    const { db, art, lotte, mom } = setup()
    for (const [who, others] of [[art, ['lotte', 'mom']], [lotte, ['art', 'mom']], [mom, ['art', 'lotte']]] as const) {
      const text = JSON.stringify(exportAccount(db, who.id))
      for (const other of others) expect(text).not.toContain(`${other}@example.test`)
    }
  })

  it('is "not found" for an account that isn\'t there', () => {
    expect(codeOf(() => exportAccount(makeDb(), 1))).toBe('not_found')
  })
})

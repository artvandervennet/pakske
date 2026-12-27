import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { getListView } from '../server/domain/list-view'
import { addOwnGift, deleteOwnGift, listOwnGifts, OWN_GIFTS_MAX, setOwnGiftInHand } from '../server/domain/own-gifts'
import { deleteUser } from '../server/domain/users'
import { ownGiftInput } from '../shared/schemas/input'
import type { GivenGroup, GivenWish, OwnGift } from '../shared/schemas/list'
import { withOwnGifts } from '../shared/utils/giving'
import { addList, addUser, addWishTo, codeOf, makeDb } from './helpers'

function setup() {
  const db = makeDb()
  const art = addUser(db, 'art')
  const mom = addUser(db, 'mom')
  return { db, art, mom }
}

describe('what someone gives that is on no list', () => {
  it('is kept with what it is, who it is for and whether it is bought, the last one first', () => {
    const { db, mom } = setup()
    const scarf = addOwnGift(db, mom.id, { title: 'Sjaal', forName: 'Oma', inHand: true })
    const book = addOwnGift(db, mom.id, { title: 'Kookboek', forName: 'Art', inHand: false })
    expect(scarf).toEqual({ id: scarf.id, title: 'Sjaal', forName: 'Oma', inHand: true })
    expect(listOwnGifts(db, mom.id)).toEqual([
      { id: book.id, title: 'Kookboek', forName: 'Art', inHand: false },
      { id: scarf.id, title: 'Sjaal', forName: 'Oma', inHand: true },
    ])
  })

  it('counts as bought unless the person says otherwise, and needs both a name and a title', () => {
    expect(ownGiftInput.parse({ title: ' Sjaal ', forName: ' Oma ' })).toEqual({ title: 'Sjaal', forName: 'Oma', inHand: true })
    expect(ownGiftInput.safeParse({ title: '', forName: 'Oma' }).success).toBe(false)
    expect(ownGiftInput.safeParse({ title: 'Sjaal', forName: ' ' }).success).toBe(false)
  })

  it('is marked as bought, and unmarked, by the one who wrote it down', () => {
    const { db, mom } = setup()
    const scarf = addOwnGift(db, mom.id, { title: 'Sjaal', forName: 'Oma', inHand: false })
    setOwnGiftInHand(db, mom.id, scarf.id, true)
    expect(listOwnGifts(db, mom.id)[0]).toMatchObject({ inHand: true })
    setOwnGiftInHand(db, mom.id, scarf.id, false)
    expect(listOwnGifts(db, mom.id)[0]).toMatchObject({ inHand: false })
  })

  it('is nobody else\'s: not to read, mark or delete, also not for the person it is for', () => {
    const { db, art, mom } = setup()
    const book = addOwnGift(db, mom.id, { title: 'Kookboek', forName: 'Art', inHand: true })
    expect(listOwnGifts(db, art.id)).toEqual([])
    expect(codeOf(() => setOwnGiftInHand(db, art.id, book.id, false))).toBe('not_found')
    expect(codeOf(() => deleteOwnGift(db, art.id, book.id))).toBe('not_found')
    expect(listOwnGifts(db, mom.id)).toHaveLength(1)
  })

  it('changes nothing about the lists of the person it is for', () => {
    const { db, art, mom } = setup()
    const token = addList(db, art.id)
    addWishTo(db, art.id, token, 'Boek')
    const before = [getListView(db, token, art.id), getListView(db, token, null)]
    addOwnGift(db, mom.id, { title: 'Kookboek', forName: 'Art', inHand: true })
    expect([getListView(db, token, art.id), getListView(db, token, null)]).toEqual(before)
  })

  it('is deleted, and then gone for good', () => {
    const { db, mom } = setup()
    const scarf = addOwnGift(db, mom.id, { title: 'Sjaal', forName: 'Oma', inHand: true })
    deleteOwnGift(db, mom.id, scarf.id)
    expect(listOwnGifts(db, mom.id)).toEqual([])
    expect(codeOf(() => deleteOwnGift(db, mom.id, scarf.id))).toBe('not_found')
  })

  it('goes with the account of whoever wrote it down', () => {
    const { db, mom } = setup()
    addOwnGift(db, mom.id, { title: 'Sjaal', forName: 'Oma', inHand: true })
    deleteUser(db, mom.id)
    expect(db.all('select * from own_gifts')).toEqual([])
  })

  it(`stops at ${OWN_GIFTS_MAX}`, () => {
    const { db, mom } = setup()
    for (let n = 0; n < OWN_GIFTS_MAX; n++) addOwnGift(db, mom.id, { title: `Cadeau ${n}`, forName: 'Oma', inHand: true })
    expect(codeOf(() => addOwnGift(db, mom.id, { title: 'Nog een', forName: 'Oma', inHand: true }))).toBe('gift_limit')
  })

  it('never reads what anyone ticked or wrote on a list', () => {
    expect(readFileSync('server/domain/own-gifts.ts', 'utf8')).not.toMatch(/purchases|notes/i)
  })
})

describe('beside what someone ticked, on their home page', () => {
  const wish = (title: string): GivenWish => ({ id: 1, title, image: null, mine: 1, inHand: false, quantity: 1, token: 't', listTitle: 'Kerst', removed: false })
  const gift = (id: number, title: string, forName: string): OwnGift => ({ id, title, forName, inHand: true })
  const outline = (groups: ReturnType<typeof withOwnGifts>) => groups.map(group => [group.names, group.wishes.map(one => one.title), group.own.map(one => one.title)])

  it('goes under the person with that name, whatever the capitals and accents', () => {
    const ticked: GivenGroup[] = [{ names: ['Zoë'], wishes: [wish('Boek')] }, { names: ['Art'], wishes: [wish('Sokken')] }]
    expect(outline(withOwnGifts(ticked, [gift(1, 'Sjaal', ' zoe '), gift(2, 'Kaars', 'ART')]))).toEqual([
      [['Zoë'], ['Boek'], ['Sjaal']],
      [['Art'], ['Sokken'], ['Kaars']],
    ])
  })

  it('gets a group of its own, after the others, for a name nothing is ticked for', () => {
    const ticked: GivenGroup[] = [{ names: ['Art'], wishes: [wish('Sokken')] }]
    expect(outline(withOwnGifts(ticked, [gift(2, 'Thee', 'Oma'), gift(1, 'Sjaal', 'oma'), gift(3, 'Wijn', 'Buur')]))).toEqual([
      [['Art'], ['Sokken'], []],
      [['Oma'], [], ['Thee', 'Sjaal']],
      [['Buur'], [], ['Wijn']],
    ])
  })

  it('stays out of a group for several people, and of the one for an account that is gone', () => {
    const ticked: GivenGroup[] = [{ names: ['Art', 'Lot'], wishes: [wish('Lamp')] }, { names: [], wishes: [wish('Boek')] }]
    expect(outline(withOwnGifts(ticked, [gift(1, 'Sjaal', 'Art')]))).toEqual([
      [['Art', 'Lot'], ['Lamp'], []],
      [[], ['Boek'], []],
      [['Art'], [], ['Sjaal']],
    ])
  })

  it('goes under the first of two people with the same name', () => {
    const ticked: GivenGroup[] = [{ names: ['Art'], wishes: [wish('Sokken')] }, { names: ['Art'], wishes: [wish('Boek')] }]
    expect(outline(withOwnGifts(ticked, [gift(1, 'Sjaal', 'Art')]))).toEqual([
      [['Art'], ['Sokken'], ['Sjaal']],
      [['Art'], ['Boek'], []],
    ])
  })

  it('leaves what was ticked as it is when nothing is written down', () => {
    const ticked: GivenGroup[] = [{ names: ['Art'], wishes: [wish('Sokken')] }]
    expect(withOwnGifts(ticked, [])).toEqual([{ names: ['Art'], wishes: [wish('Sokken')], own: [], ideas: [] }])
    expect(withOwnGifts([], [])).toEqual([])
  })
})

import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Db } from '../server/db/client'
import { addIdea, deleteIdea, ideaPicture, IDEAS_MAX, isIdeaPicture, listIdeas, setIdeaCover, setIdeaGiving, setIdeaImage, setIdeaInHand, setIdeaPrice, setIdeaTitle, updateIdea, withIdeas } from '../server/domain/ideas'
import { deleteList, relinkList } from '../server/domain/lists'
import { listOwnGifts } from '../server/domain/own-gifts'
import { listGivenTo, setPurchase } from '../server/domain/purchases'
import { picturesInUse, purge } from '../server/domain/purge'
import { listToFind } from '../server/domain/to-find'
import { deleteUser } from '../server/domain/users'
import { rememberList } from '../server/domain/visits'
import { clearHits } from '../server/utils/rate-limit'
import { refreshIdeaLink } from '../server/utils/wish-link'
import { ideaInput, ideaPatchInput } from '../shared/schemas/input'
import { KEPT_FOR_BUYERS_DAYS } from '../shared/utils/kept-for-buyers'
import { addList, addOwner, addUser, addWishTo, codeOf, makeDb } from './helpers'

const DAY = 24 * 60 * 60 * 1000
const LINK = 'https://winkel.test/lamp'
const FILE = `${'ab'.repeat(16)}.png`

const dataDir = mkdtempSync(join(tmpdir(), 'pakske-ideas-'))
beforeEach(() => vi.stubGlobal('useRuntimeConfig', () => ({ dataDir })))

function setup() {
  const db = makeDb()
  const art = addUser(db, 'art')
  const mom = addUser(db, 'mom')
  const sis = addUser(db, 'sis')
  const token = addList(db, art.id)
  rememberList(db, mom.id, token)
  rememberList(db, sis.id, token)
  const add = (title: string, urls: string[] = []) => addIdea(db, mom.id, token, ideaInput.parse({ title, urls }))
  return { db, art, mom, sis, token, add }
}

const given = (db: Db, userId: number, now?: Date) => withIdeas(db, userId, listGivenTo(db, userId, now), now)

describe('ideas on someone else\'s list', () => {
  it('are kept with what a wish has, in the order they were added', () => {
    const { db, mom, token, add } = setup()
    const lamp = add('Lamp')
    add('Boek')
    updateIdea(db, mom.id, token, lamp.id, ideaPatchInput.parse({ description: ' Groen ', urls: [LINK], quantity: 2, price: { cents: 1250, currency: 'EUR' } }))
    expect(listIdeas(db, mom.id, token)).toEqual([
      { id: lamp.id, title: 'Lamp', description: 'Groen', urls: [LINK], image: null, imageFromLink: false, quantity: 2, price: { cents: 1250, currency: 'EUR', fromLink: false }, giving: false },
      expect.objectContaining({ title: 'Boek', quantity: 1 }),
    ])
  })

  it('need a name and an amount with an end', () => {
    expect(ideaInput.safeParse({ title: ' ' }).success).toBe(false)
    expect(ideaPatchInput.safeParse({ quantity: null }).success).toBe(false)
    expect(ideaPatchInput.safeParse({ giving: true }).success).toBe(false)
    expect(ideaPatchInput.safeParse({}).success).toBe(false)
  })

  it('are out of reach for everyone else, whatever they try', () => {
    const { db, art, sis, token, add } = setup()
    const { id } = add('Lamp', [LINK])
    const tries = (userId: number) => [
      () => updateIdea(db, userId, token, id, { title: 'X' }),
      () => deleteIdea(db, userId, token, id),
      () => setIdeaGiving(db, userId, token, id, true),
      () => setIdeaImage(db, userId, token, id, FILE),
      () => setIdeaCover(db, userId, token, id, LINK, FILE),
      () => setIdeaTitle(db, userId, token, id, LINK, 'X'),
      () => setIdeaPrice(db, userId, token, id, LINK, { cents: 1, currency: 'EUR' }),
    ].map(codeOf)
    expect(new Set(tries(sis.id))).toEqual(new Set(['not_found']))
    // An owner gets the same answer for an idea that exists and one that doesn't.
    expect(new Set(tries(art.id))).toEqual(new Set(['forbidden']))
    expect(codeOf(() => deleteIdea(db, art.id, token, 999))).toBe('forbidden')
    for (const userId of [art.id, sis.id]) {
      expect(codeOf(() => ideaPicture(db, userId, token, id))).toBe('not_found')
      expect(codeOf(() => setIdeaInHand(db, userId, id, true))).toBe('not_found')
      expect(given(db, userId)).toEqual([])
    }
  })

  it('answer to the list they are on, and to no other', () => {
    const { db, art, mom, token, add } = setup()
    const { id } = add('Lamp')
    const other = addList(db, art.id, 'Anders')
    expect(listIdeas(db, mom.id, other)).toEqual([])
    expect(codeOf(() => deleteIdea(db, mom.id, other, id))).toBe('not_found')
    expect(listIdeas(db, mom.id, token)).toHaveLength(1)
  })

  it('are for someone else\'s live list', () => {
    const { db, art, mom, token, add } = setup()
    add('Lamp')
    expect(codeOf(() => addIdea(db, art.id, token, ideaInput.parse({ title: 'X' })))).toBe('forbidden')
    deleteList(db, art.id, token)
    expect(codeOf(() => add('Boek'))).toBe('not_found')
    expect(codeOf(() => listIdeas(db, mom.id, token))).toBe('not_found')
  })

  it(`stop at ${IDEAS_MAX} for each person`, () => {
    const { db, sis, token, add } = setup()
    for (let n = 0; n < IDEAS_MAX; n++) add(`Idee ${n}`)
    expect(codeOf(() => add('Nog een'))).toBe('idea_limit')
    expect(addIdea(db, sis.id, token, ideaInput.parse({ title: 'Muts' })).title).toBe('Muts')
  })

  it('read nothing of what was bought or written', () => {
    const tables = /import \{([^}]*)\} from '\.\.\/db\/schema'/.exec(readFileSync('server/domain/ideas.ts', 'utf8'))![1]
    expect(tables).not.toMatch(/purchases|notes/)
  })
})

describe('the photo of an idea', () => {
  it('has an address that names no file, and is known as one', () => {
    const { db, mom, token, add } = setup()
    const { id } = add('Lamp')
    const { idea } = setIdeaImage(db, mom.id, token, id, FILE)
    expect(idea.image).toBe(`/api/lists/${token}/ideas/${id}/image?v=abababab`)
    expect(ideaPicture(db, mom.id, token, id)).toBe(FILE)
    expect(isIdeaPicture(db, FILE)).toBe(true)
    expect(isIdeaPicture(db, 'other.png')).toBe(false)
    expect(picturesInUse(db)).toEqual(new Set([FILE]))
  })

  it('is given up when it is replaced, or its idea or writer goes', () => {
    const { db, mom, token, add } = setup()
    const lamp = add('Lamp')
    setIdeaImage(db, mom.id, token, lamp.id, 'one.png')
    expect(setIdeaImage(db, mom.id, token, lamp.id, 'two.png').unused).toEqual(['one.png'])
    expect(deleteIdea(db, mom.id, token, lamp.id)).toEqual({ unused: ['two.png'] })
    setIdeaImage(db, mom.id, token, add('Boek').id, 'three.png')
    expect(deleteUser(db, mom.id).unused).toContain('three.png')
    expect(db.all('select * from ideas')).toEqual([])
  })

  it('goes with the list, once that is erased', () => {
    const { db, art, mom, token, add } = setup()
    setIdeaImage(db, mom.id, token, add('Lamp').id, FILE)
    deleteList(db, art.id, token)
    expect(purge(db, new Date(Date.now() + (KEPT_FOR_BUYERS_DAYS - 1) * DAY))).toEqual({ unused: [] })
    expect(purge(db, new Date(Date.now() + (KEPT_FOR_BUYERS_DAYS + 1) * DAY))).toEqual({ unused: [FILE] })
    expect(db.all('select * from ideas')).toEqual([])
  })

  it('that came from a link goes with the link, and its own stays', () => {
    const { db, mom, token, add } = setup()
    const { id } = add('Lamp', [LINK])
    setIdeaCover(db, mom.id, token, id, LINK, 'cover.png')
    expect(updateIdea(db, mom.id, token, id, { urls: [] })).toMatchObject({ unused: ['cover.png'], coverOf: null, idea: { image: null } })
    updateIdea(db, mom.id, token, id, { urls: [LINK] })
    setIdeaImage(db, mom.id, token, id, 'own.png')
    expect(setIdeaCover(db, mom.id, token, id, LINK, 'late.png')).toEqual({ idea: null, unused: ['late.png'] })
    expect(updateIdea(db, mom.id, token, id, { urls: [] }).unused).toEqual([])
  })
})

describe('an idea with a link', () => {
  it('takes the name, price and photo of the page', async () => {
    const { db, mom, token, add } = setup()
    clearHits(`cover:${mom.id}`)
    const { id } = add('winkel.test', [LINK])
    const idea = await refreshIdeaLink(db, mom.id, token, id, LINK, { cover: true, price: true, title: true }, async () => ({
      cover: { data: Buffer.from('picture'), ext: 'png' }, price: { cents: 4999, currency: 'EUR' }, title: 'Leeslamp',
    }))
    expect(idea).toMatchObject({ title: 'Leeslamp', price: { cents: 4999, fromLink: true }, imageFromLink: true })
    expect(readdirSync(join(dataDir, 'uploads'))).toEqual([ideaPicture(db, mom.id, token, id)])
  })
})

describe('a ticked idea', () => {
  it('is on the home page beside the wishes for that person, until the tick goes', () => {
    const { db, art, mom, token, add } = setup()
    const { id } = add('Lamp')
    expect(given(db, mom.id)).toEqual([])
    setIdeaGiving(db, mom.id, token, id, true)
    expect(given(db, mom.id)).toEqual([{
      ids: [art.id], names: ['Art'], wishes: [],
      ideas: [{ id, title: 'Lamp', image: null, quantity: 1, inHand: false, token, listTitle: 'Kerst', listDeleted: false }],
    }])
    setPurchase(db, token, addWishTo(db, art.id, token, 'Sokken').id, mom.id, 1)
    expect(given(db, mom.id)).toMatchObject([{ names: ['Art'], wishes: [{ title: 'Sokken' }], ideas: [{ title: 'Lamp' }] }])
    setIdeaGiving(db, mom.id, token, id, false)
    expect(given(db, mom.id)[0]!.ideas).toEqual([])
  })

  it('takes who it is for off the people there is nothing for', () => {
    const { db, mom, token, add } = setup()
    const left = () => listToFind(db, mom.id, given(db, mom.id), listOwnGifts(db, mom.id)).people.map(person => person.name)
    const { id } = add('Lamp')
    expect(left()).toEqual(['Art'])
    setIdeaGiving(db, mom.id, token, id, true)
    expect(left()).toEqual([])
  })

  it('can be marked as bought, which goes with the tick and with a higher amount', () => {
    const { db, mom, token, add } = setup()
    const { id } = add('Lamp')
    const bought = () => given(db, mom.id)[0]!.ideas[0]!.inHand
    expect(codeOf(() => setIdeaInHand(db, mom.id, id, true))).toBe('not_found')
    setIdeaGiving(db, mom.id, token, id, true)
    setIdeaInHand(db, mom.id, id, true)
    expect(bought()).toBe(true)
    updateIdea(db, mom.id, token, id, { title: 'Leeslamp' })
    expect(bought()).toBe(true)
    updateIdea(db, mom.id, token, id, { quantity: 2 })
    expect(bought()).toBe(false)
    setIdeaInHand(db, mom.id, id, true)
    setIdeaGiving(db, mom.id, token, id, false)
    setIdeaGiving(db, mom.id, token, id, true)
    expect(bought()).toBe(false)
  })

  it('is out of sight after a new link until the list is opened again', () => {
    const { db, art, mom, token, add } = setup()
    setIdeaGiving(db, mom.id, token, add('Lamp').id, true)
    const fresh = relinkList(db, art.id, token).token
    expect(given(db, mom.id)).toEqual([])
    rememberList(db, mom.id, fresh)
    expect(given(db, mom.id)).toMatchObject([{ ideas: [{ token: fresh }] }])
  })

  it('stays for as long as a deleted list is kept, and hides from someone who became its owner', () => {
    const { db, art, mom, sis, token, add } = setup()
    setIdeaGiving(db, mom.id, token, add('Lamp').id, true)
    const theirs = addIdea(db, sis.id, token, ideaInput.parse({ title: 'Muts' }))
    setIdeaGiving(db, sis.id, token, theirs.id, true)
    addOwner(db, token, sis.id)
    expect(given(db, sis.id)).toEqual([])
    db.run(`delete from list_owners where user_id = ${sis.id}`)
    deleteList(db, art.id, token)
    expect(given(db, mom.id)).toMatchObject([{ names: ['Art'], ideas: [{ listDeleted: true }] }])
    expect(given(db, mom.id, new Date(Date.now() + (KEPT_FOR_BUYERS_DAYS + 1) * DAY))).toEqual([])
  })
})

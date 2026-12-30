import { describe, expect, it } from 'vitest'
import type { AnonWish, BuyerWish, OwnerWish } from '../shared/schemas/list'
import { linkNames, wishLine, wishOwnerTag, type Translate } from '../shared/utils/wish-line'

const t: Translate = (key: string, arg: number | Record<string, unknown>) =>
  typeof arg === 'number'
    ? `[${key} ${arg}]`
    : `[${[key, ...Object.entries(arg).map(([name, value]) => `${name}=${value}`)].join(' ')}]`

const base = {
  id: 1,
  title: 'Slimme stekkers',
  description: null,
  urls: [],
  image: null,
  imageFromLink: false,
  createdAt: '2026-11-17T10:00:00.000Z',
  updatedAt: '2026-11-17T10:00:00.000Z',
}

function owner(quantity: number | null, mine: number, extra: Partial<OwnerWish> = {}): OwnerWish {
  return { ...base, role: 'owner', quantity, mine, got: [], gives: 0, sharedWith: [], alsoOn: [], section: null, coOwners: [], alsoElsewhere: false, hideOwners: false, otherLists: [], listsShown: false, ...extra }
}

function buyer(quantity: number | null, purchases: BuyerWish['purchases'], extra: Partial<BuyerWish> = {}): BuyerWish {
  const bought = purchases.reduce((sum, purchase) => sum + purchase.quantity, 0)
  const mine = purchases.find(purchase => purchase.mine)?.quantity ?? 0
  return { ...base, role: 'buyer', quantity, sharedWith: [], alsoOn: [], section: null, removed: false, bought, mine, received: 0, giveOn: null, given: false, purchases, notes: [], ...extra }
}

describe('what the links of a wish are called', () => {
  it('is the shop each leads to, without "www."', () => {
    expect(linkNames(['https://www.coolblue.be/x', 'http://bol.com/y?z=1'])).toEqual(['coolblue.be', 'bol.com'])
    expect(linkNames([])).toEqual([])
  })

  it('numbers the later links to one shop, so no two read the same', () => {
    expect(linkNames(['https://www.bol.com/a', 'https://coolblue.be/x', 'https://bol.com/b', 'https://www.bol.com/c']))
      .toEqual(['bol.com', 'coolblue.be', 'bol.com (2)', 'bol.com (3)'])
  })

  it('falls back on the link itself when it names no shop', () => {
    expect(linkNames(['geen adres'])).toEqual(['geen adres'])
  })
})

describe("a row's second line", () => {
  it('never tells an owner what is left, whatever the amount', () => {
    for (const quantity of [1, 3, null]) {
      for (const mine of [0, 1, 2]) {
        const line = wishLine(owner(quantity, mine, { urls: ['https://www.coolblue.be/x', 'https://www.bol.com/y'] }), t)
        expect(line).not.toContain('wish.left')
      }
    }
  })

  it('tells an owner who got it themselves that they did', () => {
    expect(wishLine(owner(1, 1), t)).toBe('[wish.yours 1]')
    expect(wishLine(owner(3, 3), t)).toBe('[wish.yours 3]')
  })

  it('says nothing of what is in while more is wanted', () => {
    for (const quantity of [3, null]) {
      expect(wishLine(owner(quantity, 2), t)).toBe('')
      expect(wishLine(owner(quantity, 2, { description: 'Maat 42' }), t)).toBe('Maat 42')
    }
  })

  it('says who it came from once that is filled in, each name once', () => {
    const from = (name: string | null) => ({ id: 'a', title: 'x', image: null, from: name, quantity: 1, receivedOn: null, useBy: null, used: false, detailed: false })
    expect(wishLine(owner(1, 1, { got: [from('Mom')] }), t)).toMatch(/^\[wish\.yoursFrom .*names=Mom/)
    expect(wishLine(owner(3, 3, { got: [from('Mom'), from(null), from('Mom')] }), t)).toMatch(/names=Mom(?!, Mom)/)
  })

  it('ends with what the owner wrote with it, each note once', () => {
    const noted = (note: string | null) => ({ id: 'a', title: 'x', image: null, from: 'Mom', quantity: 1, most: 1, receivedOn: null, useBy: null, used: false, note, detailed: true })
    expect(wishLine(owner(1, 1, { got: [noted('De blauwe.')] }), t)).toMatch(/^\[wish\.yoursFrom .*\] · De blauwe\.$/)
    expect(wishLine(owner(3, 3, { got: [noted('De blauwe.'), noted(null), noted('De blauwe.')] }), t)).toMatch(/\] · De blauwe\.$/)
    expect(wishLine(owner(1, 1, { got: [noted(null)] }), t)).toMatch(/\]$/)
  })

  it('tells a buyer it was received, but not the one whose gift that was', () => {
    expect(wishLine(buyer(1, [], { received: 1 }), t)).toBe('[wish.received 1]')
    expect(wishLine(buyer(3, [], { received: 2 }), t)).toBe('')
    expect(wishLine(buyer(1, [{ name: 'Art', quantity: 1, mine: true, anonymous: false }], { received: 1, given: true }), t)).toBe('')
  })

  it("shows an owner who got nothing the wish's own text, or the shop of its first link", () => {
    expect(wishLine(owner(3, 0, { description: 'Twee  voor\nde living' }), t)).toBe('Twee voor de living')
    expect(wishLine(owner(3, 0, { urls: ['https://www.coolblue.be/x', 'https://www.bol.com/y'] }), t)).toBe('coolblue.be')
  })

  it('names who else gives, and leaves what you give to the tick and what is left to the stepper', () => {
    const line = wishLine(buyer(4, [
      { name: 'Moeke', quantity: 1, mine: false },
      { name: 'Art', quantity: 2, mine: true },
      { name: null, quantity: 1, mine: false },
    ]), t)
    expect(line).toBe('[purchase.gives name=Moeke n=1] · [purchase.someoneGives n=1]')
  })

  it('leaves the numbers out next to the names when only one was asked for', () => {
    expect(wishLine(buyer(1, [{ name: 'Moeke', quantity: 1, mine: false }]), t)).toBe('[purchase.givesThis name=Moeke]')
    expect(wishLine(buyer(1, [{ name: null, quantity: 1, mine: false, anonymous: true }]), t)).toBe('[purchase.someoneGivesThis]')
  })

  it("reads as the wish's own text, or its shop, when you are the only one who gives", () => {
    const mine = [{ name: 'Art', quantity: 1, mine: true }]
    expect(wishLine(buyer(1, mine, { description: 'Rood' }), t)).toBe('Rood')
    expect(wishLine(buyer(3, mine, { urls: ['https://www.bol.com/y'] }), t)).toBe('bol.com')
    expect(wishLine(buyer(1, mine), t)).toBe('')
    expect(wishLine(buyer(1, [], { description: 'Rood' }), t)).toBe('Rood')
  })

  it('says nothing about what is left to a buyer when the wish is unlimited', () => {
    expect(wishLine(buyer(null, [{ name: 'Moeke', quantity: 5, mine: false }]), t)).toBe('[purchase.gives name=Moeke n=5]')
  })

  it('never says something is left on a removed wish', () => {
    for (const quantity of [1, 3, null]) {
      const line = wishLine(buyer(quantity, [{ name: 'Moeke', quantity: 1, mine: false }], { removed: true }), t)
      expect(line).not.toContain('wish.left')
      expect(line).toContain('Moeke')
    }
  })
})

function anon(extra: Partial<AnonWish> = {}): AnonWish {
  return { ...base, role: 'anon', quantity: 1, sharedWith: [], alsoOn: [], section: null, ...extra }
}

describe('the tag that says whose wish it is too', () => {
  it('names the owners who are not on this list, for everyone who sees the row', () => {
    const lotte = { sharedWith: ['Lotte'] }
    expect(wishOwnerTag(buyer(1, [], lotte), false)).toEqual({ key: 'wish.with', names: ['Lotte'] })
    expect(wishOwnerTag(anon(lotte), false)).toEqual({ key: 'wish.with', names: ['Lotte'] })
    expect(wishOwnerTag(owner(1, 0, lotte), true)).toEqual({ key: 'wish.with', names: ['Lotte'] })
    expect(wishOwnerTag(buyer(1, [], { sharedWith: ['Lotte', 'Sam'] }), false))
      .toEqual({ key: 'wish.with', names: ['Lotte', 'Sam'] })
  })

  it('names the others before saying it is yours, on a list that is not yours', () => {
    expect(wishOwnerTag(owner(1, 0, { sharedWith: ['Sam'] }), false)).toEqual({ key: 'wish.with', names: ['Sam'] })
  })

  it('says "also yours" to an owner of the wish on someone else\'s list', () => {
    expect(wishOwnerTag(owner(1, 0), false)).toEqual({ key: 'wish.alsoYours' })
    expect(wishOwnerTag(owner(3, 2), false)).toEqual({ key: 'wish.alsoYours' })
  })

  it("has no tag for a wish of this list's owners only", () => {
    expect(wishOwnerTag(owner(1, 0), true)).toBeNull()
    expect(wishOwnerTag(anon(), false)).toBeNull()
  })

  it('has no tag for a buyer of a plain wish', () => {
    expect(wishOwnerTag(buyer(1, [{ name: 'Moeke', quantity: 1, mine: false }]), false)).toBeNull()
  })

  it('has no tag on a wish that was taken off this list', () => {
    expect(wishOwnerTag(buyer(1, [{ name: 'Moeke', quantity: 1, mine: false }], { removed: true, sharedWith: ['Lotte'] }), false)).toBeNull()
  })
})

describe('the tag of a wish shared in secret', () => {
  it('tells an owner that others don\'t see it', () => {
    expect(wishOwnerTag(owner(1, 0, { sharedWith: ['Lotte'], hideOwners: true }), true)).toEqual({ key: 'wish.withSecret', names: ['Lotte'] })
    expect(wishOwnerTag(owner(1, 0, { sharedWith: ['Lotte'] }), true)).toEqual({ key: 'wish.with', names: ['Lotte'] })
  })
})

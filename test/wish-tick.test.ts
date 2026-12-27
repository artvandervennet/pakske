import { describe, expect, it } from 'vitest'
import type { AnonWish, BuyerWish, OwnerWish } from '../shared/schemas/list'
import { anonymousShown, canRaise, givenByMe, isCheckedOff, isCrossedOut, tickBody, tickCeiling, tickQuestion, tickRefusal, tickState, withMine } from '../shared/utils/wish-tick'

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

function owner(quantity: number | null, mine: number): OwnerWish {
  return { ...base, role: 'owner', quantity, mine, got: [], gives: 0, sharedWith: [], alsoOn: [], section: null, coOwners: [], alsoElsewhere: false, hideOwners: false, otherLists: [], listsShown: false }
}

function buyer(quantity: number | null, bought: number, mine: number, extra: Partial<BuyerWish> = {}): BuyerWish {
  return { ...base, role: 'buyer', quantity, sharedWith: [], alsoOn: [], section: null, removed: false, bought, mine, received: 0, giveOn: null, given: false, purchases: [], notes: [], ...extra }
}

const anon: AnonWish = { ...base, role: 'anon', quantity: 1, sharedWith: [], alsoOn: [], section: null }

describe('who may raise their number', () => {
  it('lets an owner raise up to what they asked for, and without a limit when there is none', () => {
    expect(canRaise(owner(3, 2), 2)).toBe(true)
    expect(canRaise(owner(3, 3), 3)).toBe(false)
    // Their own number, ahead of the list.
    expect(canRaise(owner(3, 2), 3)).toBe(false)
    expect(canRaise(owner(null, 5), 9)).toBe(true)
  })

  it("doesn't let a buyer raise when nothing is left", () => {
    expect(canRaise(buyer(1, 1, 0), 0)).toBe(false)
    expect(canRaise(buyer(3, 3, 1), 1)).toBe(false)
    expect(canRaise(buyer(2, 4, 0), 0)).toBe(false)
  })

  it('counts what the buyer just asked for before the list catches up', () => {
    expect(canRaise(buyer(3, 2, 1), 1)).toBe(true)
    expect(canRaise(buyer(3, 2, 1), 2)).toBe(false)
  })

  it('lets a buyer raise while something is left, or when there is no limit', () => {
    expect(canRaise(buyer(1, 0, 0), 0)).toBe(true)
    expect(canRaise(buyer(3, 2, 0), 0)).toBe(true)
    expect(canRaise(buyer(null, 40, 3), 3)).toBe(true)
  })

  it("doesn't let a buyer raise on a removed wish, even with plenty left", () => {
    for (const quantity of [1, 5, null]) {
      expect(canRaise(buyer(quantity, 0, 0, { removed: true }), 0)).toBe(false)
    }
  })

  it("doesn't let a visitor who isn't logged in raise", () => {
    expect(canRaise(anon, 0)).toBe(false)
  })
})

describe('what the owners got, for a buyer', () => {
  it('counts as taken when nobody ticked it', () => {
    expect(canRaise(buyer(1, 0, 0, { received: 1 }), 0)).toBe(false)
    expect(tickCeiling(buyer(3, 0, 0, { received: 2 }))).toBe(1)
    expect(isCrossedOut(buyer(1, 0, 0, { received: 1 }))).toBe(true)
  })

  it('is not counted on top of what buyers gave: it can be the same', () => {
    expect(tickCeiling(buyer(3, 1, 0, { received: 1 }))).toBe(2)
    expect(tickCeiling(buyer(3, 1, 1, { received: 1 }))).toBe(3)
    expect(isCrossedOut(buyer(1, 1, 1, { received: 1 }))).toBe(false)
  })
})

describe('the question before a check goes', () => {
  const gift = { id: 'a', title: 'Boek', image: null, from: null, quantity: 1, receivedOn: '2026-12-24', useBy: null, used: false, detailed: false }

  it('is there only when something written with it would be lost', () => {
    const plainly = { ...owner(1, 1), got: [gift] }
    const written = { ...owner(1, 1), got: [{ ...gift, detailed: true }] }
    expect(tickQuestion(plainly, 1, 0, true)).toBe(null)
    expect(tickQuestion(written, 1, 0, true)).toBe('forget')
    expect(tickQuestion(written, 1, 2, true)).toBe(null)
    expect(tickQuestion(owner(1, 0), 0, 1, true)).toBe(null)
  })

  it('comes once before a check that can name a giver, and not where no name is filled in', () => {
    expect(tickQuestion(owner(1, 0), 0, 1, false)).toBe('spoiler')
    expect(tickQuestion(owner(1, 0), 0, 1, true)).toBe(null)
    expect(tickQuestion(owner(1, 1), 1, 0, false)).toBe(null)
    for (const asked of [2, null]) expect(tickQuestion(owner(asked, 0), 0, 1, false)).toBe(null)
    expect(tickQuestion(buyer(1, 0, 0), 0, 1, false)).toBe(null)
  })

  it('is never needed for a buyer', () => {
    expect(tickQuestion(buyer(3, 0, 0), 0, 1, true)).toBe(null)
    expect(tickQuestion(buyer(3, 1, 1), 1, 0, true)).toBe(null)
  })
})

describe('the words for a refusal', () => {
  it('depend only on the error code and on whether the wish is wanted once', () => {
    expect(tickRefusal('quantity_exceeded', true)).toEqual({ key: 'tick.taken', gone: false })
    expect(tickRefusal('quantity_exceeded', false)).toEqual({ key: 'tick.notEnough', gone: false })
    for (const once of [true, false]) {
      expect(tickRefusal('wish_removed', once)).toEqual({ key: 'tick.removed', gone: true })
      expect(tickRefusal('not_found', once)).toEqual({ key: 'tick.gone', gone: true })
    }
  })

  it('leave any other error to its own sentence', () => {
    expect(tickRefusal('rate_limited', true)).toBeNull()
    expect(tickRefusal('unknown', false)).toBeNull()
  })
})

describe("a wish's tick state", () => {
  it('changes with the numbers that decide a tick', () => {
    const before = buyer(3, 1, 0)
    expect(tickState(buyer(3, 2, 0))).not.toBe(tickState(before))
    expect(tickState(buyer(3, 1, 1))).not.toBe(tickState(before))
    expect(tickState(buyer(2, 1, 0))).not.toBe(tickState(before))
    expect(tickState(buyer(3, 1, 0, { removed: true }))).not.toBe(tickState(before))
    expect(tickState(owner(3, 1))).not.toBe(tickState(owner(3, 0)))
  })

  it("stays the same when only the wish's words change", () => {
    expect(tickState(buyer(3, 1, 0, { title: 'Iets anders', description: 'Rood' }))).toBe(tickState(buyer(3, 1, 0)))
  })
})

describe('the number after the slash in the stepper', () => {
  it('shows a buyer the most they can get: their own and what is left', () => {
    expect(tickCeiling(buyer(4, 2, 0))).toBe(2)
    expect(tickCeiling(buyer(4, 3, 1))).toBe(2)
    expect(tickCeiling(buyer(4, 0, 0))).toBe(4)
    expect(tickCeiling(buyer(4, 4, 4))).toBe(4)
  })

  it('never shows a buyer less than they have, even when others bought too many', () => {
    expect(tickCeiling(buyer(2, 4, 0))).toBe(0)
    expect(tickCeiling(buyer(2, 4, 1))).toBe(1)
  })

  it('shows a buyer of a removed wish only what they have', () => {
    expect(tickCeiling(buyer(4, 1, 1, { removed: true }))).toBe(1)
  })

  it('shows an owner what was asked for, never what is left', () => {
    for (const mine of [0, 1, 3]) expect(tickCeiling(owner(4, mine))).toBe(4)
  })

  it('has no number for an unlimited wish', () => {
    expect(tickCeiling(buyer(null, 3, 1))).toBeNull()
    expect(tickCeiling(owner(null, 0))).toBeNull()
  })
})

describe('when a row shows as checked off', () => {
  it('checks it off for a buyer once everything asked for is taken, by anyone', () => {
    expect(isCheckedOff(buyer(1, 1, 0))).toBe(true)
    expect(isCheckedOff(buyer(1, 1, 1))).toBe(true)
    expect(isCheckedOff(buyer(3, 3, 1))).toBe(true)
    expect(isCheckedOff(buyer(2, 4, 0))).toBe(true)
  })

  it('leaves it open for a buyer while some are left, or when there is no limit', () => {
    expect(isCheckedOff(buyer(1, 0, 0))).toBe(false)
    expect(isCheckedOff(buyer(3, 2, 2))).toBe(false)
    expect(isCheckedOff(buyer(null, 9, 1))).toBe(false)
  })

  it('leaves a wish taken off the list to its own tag', () => {
    expect(isCheckedOff(buyer(1, 1, 1, { removed: true }))).toBe(false)
  })

  it('checks it off for an owner only by what they ticked themselves', () => {
    expect(isCheckedOff(owner(1, 1))).toBe(true)
    expect(isCheckedOff(owner(3, 3))).toBe(true)
    expect(isCheckedOff(owner(3, 2))).toBe(false)
    expect(isCheckedOff(owner(1, 0))).toBe(false)
    expect(isCheckedOff(owner(null, 4))).toBe(false)
  })

  it('never checks it off for a visitor who is not logged in', () => {
    expect(isCheckedOff(anon)).toBe(false)
  })
})

describe('what the viewer gives themselves', () => {
  it('is a wish a buyer has a number on, however many others took', () => {
    expect(givenByMe(buyer(1, 1, 1))).toBe(true)
    expect(givenByMe(buyer(4, 3, 1))).toBe(true)
    expect(givenByMe(buyer(null, 9, 2))).toBe(true)
    expect(givenByMe(buyer(1, 1, 1, { removed: true }))).toBe(true)
  })

  it('is not a wish only others took, or nobody', () => {
    expect(givenByMe(buyer(1, 1, 0))).toBe(false)
    expect(givenByMe(buyer(3, 0, 0))).toBe(false)
  })

  it("is never an owner's own tick: that is having it, not giving it", () => {
    expect(givenByMe(owner(1, 1))).toBe(false)
    expect(givenByMe(owner(null, 3))).toBe(false)
  })

  it('is nothing for a visitor who is not logged in', () => {
    expect(givenByMe(anon)).toBe(false)
  })
})

describe('when a row is greyed and crossed out', () => {
  it('is when others took everything and the viewer gives none of it', () => {
    expect(isCrossedOut(buyer(1, 1, 0))).toBe(true)
    expect(isCrossedOut(buyer(3, 3, 0))).toBe(true)
  })

  it('never is a row the viewer gives, even when the wish is fully taken', () => {
    expect(isCrossedOut(buyer(1, 1, 1))).toBe(false)
    expect(isCrossedOut(buyer(3, 3, 1))).toBe(false)
  })

  it('is not while some are left', () => {
    expect(isCrossedOut(buyer(3, 2, 0))).toBe(false)
    expect(isCrossedOut(buyer(null, 9, 0))).toBe(false)
  })

  it('stays as it was for an owner: by their own ticks only', () => {
    expect(isCrossedOut(owner(1, 1))).toBe(true)
    expect(isCrossedOut(owner(3, 2))).toBe(false)
    expect(isCrossedOut(owner(1, 0))).toBe(false)
  })
})

describe('what a tick sends about giving without your name', () => {
  const mineAnonymous = buyer(3, 1, 1, { purchases: [{ name: 'Art', quantity: 1, mine: true, anonymous: true }] })
  const mineNamed = buyer(3, 1, 1, { purchases: [{ name: 'Art', quantity: 1, mine: true, anonymous: false }] })

  it("leaves the field out when the person chose nothing, so the server applies the account's setting", () => {
    const body = tickBody(buyer(3, 0, 0), 1, undefined)
    expect(body).toStrictEqual({ quantity: 1 })
    expect('anonymous' in body).toBe(false)
  })

  it('sends what the person chose with the switch, either way', () => {
    expect(tickBody(buyer(3, 0, 0), 1, true)).toStrictEqual({ quantity: 1, anonymous: true })
    expect(tickBody(buyer(3, 0, 0), 2, false)).toStrictEqual({ quantity: 2, anonymous: false })
  })

  it('leaves an existing purchase as the server has it when nothing is chosen', () => {
    expect(tickBody(mineAnonymous, 2, undefined)).toStrictEqual({ quantity: 2 })
    expect(tickBody(mineNamed, 2, undefined)).toStrictEqual({ quantity: 2 })
  })

  it('sends a choice over an existing purchase too', () => {
    expect(tickBody(mineAnonymous, 2, false)).toStrictEqual({ quantity: 2, anonymous: false })
  })

  it("never sends it for an owner's own tick", () => {
    expect(tickBody(owner(3, 0), 1, true)).toStrictEqual({ quantity: 1 })
    expect(tickBody(owner(3, 0), 1, undefined)).toStrictEqual({ quantity: 1 })
  })
})

describe('what the switch to give without your name shows', () => {
  const mineAnonymous = buyer(3, 1, 1, { purchases: [{ name: 'Art', quantity: 1, mine: true, anonymous: true }] })
  const mineNamed = buyer(3, 1, 1, { purchases: [{ name: 'Art', quantity: 1, mine: true, anonymous: false }] })
  const othersOnly = buyer(3, 1, 0, { purchases: [{ name: null, quantity: 1, mine: false, anonymous: true }] })

  it('is what the person chose for this wish, whatever else is known', () => {
    expect(anonymousShown(mineNamed, true, false)).toBe(true)
    expect(anonymousShown(mineAnonymous, false, true)).toBe(false)
    expect(anonymousShown(buyer(3, 0, 0), true, false)).toBe(true)
  })

  it("is the purchase's own value when nothing was chosen, whatever the account's setting", () => {
    expect(anonymousShown(mineAnonymous, undefined, false)).toBe(true)
    expect(anonymousShown(mineNamed, undefined, true)).toBe(false)
  })

  it("is the account's setting when there is no purchase of their own and no choice", () => {
    expect(anonymousShown(buyer(3, 0, 0), undefined, true)).toBe(true)
    expect(anonymousShown(buyer(3, 0, 0), undefined, false)).toBe(false)
    expect(anonymousShown(othersOnly, undefined, false)).toBe(false)
  })

  it('is off for an owner and for a visitor: they give nothing here', () => {
    expect(anonymousShown(owner(3, 1), undefined, true)).toBe(false)
    expect(anonymousShown(anon, true, true)).toBe(false)
  })
})

describe('a buyer’s row while their tick is ahead of the list', () => {
  const art = { name: 'Art', anonymous: false }
  const moeke = { name: 'Moeke', quantity: 1, mine: false, anonymous: false }

  it('marks the row as theirs at the press, and adds them to who gives after the others', () => {
    const served = buyer(1, 0, 0)
    const shown = withMine(served, 1, art)
    expect(givenByMe(shown)).toBe(true)
    expect(shown).toMatchObject({ mine: 1, bought: 1, purchases: [{ name: 'Art', quantity: 1, mine: true, anonymous: false }] })
    const later = withMine(buyer(3, 1, 0, { purchases: [moeke] }), 2, { name: 'Art', anonymous: true })
    expect(later.purchases).toEqual([moeke, { name: 'Art', quantity: 2, mine: true, anonymous: true }])
  })

  it('counts what others give as the server sent it, so the title crosses out when they took the rest', () => {
    const served = buyer(2, 2, 1, { purchases: [moeke, { name: 'Art', quantity: 1, mine: true, anonymous: false }] })
    const shown = withMine(served, 0, art)
    expect(shown).toMatchObject({ mine: 0, bought: 1, purchases: [moeke] })
    expect(isCrossedOut(shown)).toBe(false)
    const full = buyer(2, 2, 1, { purchases: [{ ...moeke, quantity: 1 }, { name: 'Art', quantity: 1, mine: true, anonymous: false }] })
    expect(isCrossedOut(withMine(full, 0, art))).toBe(false)
    const othersTookAll = buyer(1, 2, 1, { purchases: [moeke, { name: 'Art', quantity: 1, mine: true, anonymous: false }] })
    expect(isCrossedOut(withMine(othersTookAll, 0, art))).toBe(true)
  })

  it('changes their own number in place, and their line follows the switch', () => {
    const served = buyer(3, 2, 1, { purchases: [{ name: 'Art', quantity: 1, mine: true, anonymous: false }, moeke] })
    expect(withMine(served, 2, art).purchases).toEqual([{ name: 'Art', quantity: 2, mine: true, anonymous: false }, moeke])
    expect(withMine(served, 1, { name: 'Art', anonymous: true }).purchases[0]!.anonymous).toBe(true)
  })

  it('is the wish as it came when the tick agrees with the list', () => {
    const served = buyer(3, 2, 1, { purchases: [{ name: 'Art', quantity: 1, mine: true, anonymous: false }, moeke] })
    expect(withMine(served, 1, art)).toBe(served)
  })

  it('gives an owner’s row their own number only, and leaves a visitor’s as it came', () => {
    const own = owner(3, 1)
    const shown = withMine(own, 3, art)
    expect(shown).toEqual({ ...own, mine: 3 })
    expect(shown).not.toHaveProperty('bought')
    expect(shown).not.toHaveProperty('purchases')
    expect(isCheckedOff(shown)).toBe(true)
    expect(withMine(own, 1, art)).toBe(own)
    expect(withMine(anon, 1, art)).toBe(anon)
  })
})

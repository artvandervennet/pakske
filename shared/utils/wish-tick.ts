import type { WishView } from '../schemas/list'

/**
 * The most one buyer can give. What the owners got counts too, but only for as far as it can't
 * be what the buyers gave: nobody told the site which of the two it is.
 */
export function leftFor(quantity: number, others: number, received: number, mine: number): number {
  return Math.max(0, quantity - Math.max(others, received - mine))
}

/** An owner is held back by what they asked for alone: anything else would tell them what the others took. */
export function canRaise(wish: WishView, mine: number): boolean {
  if (wish.role === 'anon') return false
  if (wish.role === 'owner') return wish.quantity === null || mine < wish.quantity
  if (wish.removed) return false
  if (wish.quantity === null) return true
  return mine < leftFor(wish.quantity, wish.bought - wish.mine, wish.received, wish.mine)
}

export function tickCeiling(wish: WishView): number | null {
  if (wish.quantity === null) return null
  if (wish.role !== 'buyer') return wish.quantity
  if (wish.removed) return wish.mine
  return Math.max(wish.mine, leftFor(wish.quantity, wish.bought - wish.mine, wish.received, wish.mine))
}

/** Nothing of it is left to give, so its name is crossed out. An owner only by their own ticks: anything else would tell them what buyers did. */
/**
 * All that was asked for is in, as this viewer sees it: an owner of the wish on any list that
 * shows it, and whoever ticked it, the only other person who still sees it.
 */
export function isAllGot(wish: WishView): boolean {
  if (wish.quantity === null) return false
  if (wish.role === 'owner') return wish.mine >= wish.quantity
  return wish.role === 'buyer' && !wish.removed && wish.received >= wish.quantity
}

export function isCheckedOff(wish: WishView): boolean {
  if (wish.quantity === null || wish.role === 'anon') return false
  if (wish.role === 'owner') return wish.mine >= wish.quantity
  return !wish.removed && Math.max(wish.bought, wish.received) >= wish.quantity
}

export function givenByMe(wish: WishView): boolean {
  return wish.role === 'buyer' && wish.mine > 0
}

export function withMine(wish: WishView, mine: number, own: { name: string | null, anonymous: boolean }): WishView {
  if (wish.role === 'owner') return mine === wish.mine ? wish : { ...wish, mine }
  if (wish.role !== 'buyer') return wish
  const entry = wish.purchases.find(purchase => purchase.mine)
  if (mine === wish.mine && (!entry || entry.anonymous === own.anonymous)) return wish
  const others = wish.purchases.filter(purchase => !purchase.mine)
  const purchases = mine === 0
    ? others
    : entry
      ? wish.purchases.map(purchase => (purchase.mine ? { ...purchase, quantity: mine, anonymous: own.anonymous } : purchase))
      // A new purchase is the latest, and the server lists them in the order they were made.
      : [...wish.purchases, { name: own.name, quantity: mine, mine: true, anonymous: own.anonymous }]
  return { ...wish, mine, bought: wish.bought - wish.mine + mine, purchases }
}

export type TickQuestion = 'spoiler' | 'forget'

/**
 * What an owner is asked before their own check changes. Checking off a wish they asked for once
 * can name who gives it, which they hear once a session (`told`). Taking a check off forgets what
 * was written with it; what nothing is written with goes first.
 */
export function tickQuestion(wish: WishView, from: number, to: number, told: boolean): TickQuestion | null {
  if (wish.role !== 'owner') return null
  if (to > from) return wish.quantity === 1 && !told ? 'spoiler' : null
  const open = wish.got.reduce((sum, gift) => sum + (gift.from === null && !gift.detailed ? gift.quantity : 0), 0)
  return from - to > open && wish.got.some(gift => gift.detailed) ? 'forget' : null
}

/** Without a choice the field is left out: the server knows the account's default, which may have changed in another tab. */
export function tickBody(wish: WishView, quantity: number, chosen: boolean | undefined, giveOn?: string | null): { quantity: number, anonymous?: boolean, giveOn?: string | null } {
  if (wish.role !== 'buyer') return { quantity }
  return { quantity, ...(chosen === undefined ? {} : { anonymous: chosen }), ...(giveOn === undefined ? {} : { giveOn }) }
}

export function anonymousShown(wish: WishView, chosen: boolean | undefined, accountDefault: boolean): boolean {
  if (wish.role !== 'buyer') return false
  if (chosen !== undefined) return chosen
  return wish.purchases.find(purchase => purchase.mine)?.anonymous ?? accountDefault
}

export function tickRefusal(code: string, wantedOnce: boolean): { key: string, gone: boolean } | null {
  if (code === 'quantity_exceeded') return { key: wantedOnce ? 'tick.taken' : 'tick.notEnough', gone: false }
  if (code === 'wish_removed') return { key: 'tick.removed', gone: true }
  if (code === 'not_found') return { key: 'tick.gone', gone: true }
  return null
}

export function tickState(wish: WishView): string {
  if (wish.role === 'buyer') return [wish.quantity, wish.bought, wish.mine, wish.received, wish.removed].join('/')
  if (wish.role === 'owner') return [wish.quantity, wish.mine].join('/')
  return String(wish.quantity)
}

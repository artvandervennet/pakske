import type { WishView } from '../schemas/list'

/** An owner always may: holding them back would tell them that the others took everything. */
export function canRaise(wish: WishView, mine: number): boolean {
  if (wish.role === 'anon') return false
  if (wish.role === 'owner') return true
  if (wish.removed) return false
  if (wish.quantity === null) return true
  return wish.bought + (mine - wish.mine) < wish.quantity
}

export function tickCeiling(wish: WishView): number | null {
  if (wish.quantity === null) return null
  if (wish.role !== 'buyer') return wish.quantity
  if (wish.removed) return wish.mine
  return Math.max(wish.mine, wish.quantity - (wish.bought - wish.mine))
}

/** An owner only by their own ticks: anything else would tell them what buyers did. */
export function isCheckedOff(wish: WishView): boolean {
  if (wish.quantity === null || wish.role === 'anon') return false
  if (wish.role === 'owner') return wish.mine >= wish.quantity
  return !wish.removed && wish.bought >= wish.quantity
}

export function givenByMe(wish: WishView): boolean {
  return wish.role === 'buyer' && wish.mine > 0
}

export function isCrossedOut(wish: WishView): boolean {
  return isCheckedOff(wish) && !givenByMe(wish)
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

export function needsWarning(wish: WishView, from: number, to: number): boolean {
  return wish.role === 'owner' && to > from
}

/** Without a choice the field is left out: the server knows the account's default, which may have changed in another tab. */
export function tickBody(wish: WishView, quantity: number, chosen: boolean | undefined): { quantity: number, anonymous?: boolean } {
  if (wish.role !== 'buyer' || chosen === undefined) return { quantity }
  return { quantity, anonymous: chosen }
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
  if (wish.role === 'buyer') return [wish.quantity, wish.bought, wish.mine, wish.removed].join('/')
  if (wish.role === 'owner') return [wish.quantity, wish.mine].join('/')
  return String(wish.quantity)
}

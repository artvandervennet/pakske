import type { BuyerWish, WishView } from '../schemas/list'

export interface Translate {
  (key: string, plural: number): string
  (key: string, named: Record<string, unknown>): string
  (key: string, named: Record<string, unknown>, plural: number): string
}

export function hostOf(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    return new URL(url).host.replace(/^www\./, '')
  }
  catch {
    return null
  }
}

export function linkNames(urls: readonly string[]): string[] {
  const seen = new Map<string, number>()
  return urls.map((url) => {
    const name = hostOf(url) ?? url
    const count = (seen.get(name) ?? 0) + 1
    seen.set(name, count)
    return count === 1 ? name : `${name} (${count})`
  })
}

/** An owner never sees how many are left: that would tell them what others bought. */
export function wishLine(wish: WishView, t: Translate): string {
  if (wish.role === 'owner' && wish.mine > 0) {
    const names = [...new Set(wish.got.flatMap(gift => gift.from ?? []))].join(', ')
    if (wish.quantity !== null && wish.mine < wish.quantity) {
      const n = { n: wish.mine, quantity: wish.quantity }
      return names ? t('wish.yoursPartFrom', { ...n, names }) : t('wish.yoursPart', n)
    }
    if (wish.quantity === null && !names) return t('wish.yoursSoFar', { n: wish.mine })
    return names ? t('wish.yoursFrom', { n: wish.mine, names }, wish.mine) : t('wish.yours', wish.mine)
  }
  if (wish.role === 'buyer') {
    const others = wish.purchases.filter(purchase => !purchase.mine)
    // Of a part of it the tag tells how many are still wanted.
    const received = wish.quantity !== null && wish.received >= wish.quantity && !wish.given ? [t('wish.received', wish.received)] : []
    const said = [...received, ...others.map(purchase => givingWords(wish, purchase, t))]
    if (said.length > 0) return said.join(' · ')
  }
  const text = wish.description?.replace(/\s+/g, ' ').trim()
  // The row cuts the line off with an ellipsis; this only keeps the payload small.
  return text ? text.slice(0, 160) : (hostOf(wish.urls[0]) ?? '')
}

function givingWords(wish: BuyerWish, purchase: BuyerWish['purchases'][number], t: Translate): string {
  const once = wish.quantity === 1
  if (purchase.name === null) return once ? t('purchase.someoneGivesThis', {}) : t('purchase.someoneGives', { n: purchase.quantity })
  return once ? t('purchase.givesThis', { name: purchase.name }) : t('purchase.gives', { name: purchase.name, n: purchase.quantity })
}

export function wishOwnerTag(wish: WishView, viewerOwnsList: boolean):
  { key: 'wish.with' | 'wish.withSecret', names: string[] } | { key: 'wish.alsoYours' } | null {
  if (wish.role === 'buyer' && wish.removed) return null
  if (wish.sharedWith.length > 0) {
    return { key: wish.role === 'owner' && wish.hideOwners ? 'wish.withSecret' : 'wish.with', names: wish.sharedWith }
  }
  if (wish.role === 'owner' && !viewerOwnsList) return { key: 'wish.alsoYours' }
  return null
}

export function wishAmountTag(wish: WishView, t: Translate): string | null {
  if (wish.quantity === null) return t('wish.unlimited', {})
  const got = wish.role === 'owner' ? wish.mine : wish.role === 'buyer' && !wish.removed ? wish.received : 0
  if (got > 0 && got < wish.quantity) return t('wish.stillWanted', { n: wish.quantity - got })
  return wish.quantity > 1 ? t('wish.wanted', { n: wish.quantity }) : null
}

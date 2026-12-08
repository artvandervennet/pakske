import type { WishView } from '../schemas/list'

export function removedLast(wishes: WishView[]): WishView[] {
  const isRemoved = (wish: WishView) => wish.role === 'buyer' && wish.removed
  return [...wishes.filter(wish => !isRemoved(wish)), ...wishes.filter(isRemoved)]
}

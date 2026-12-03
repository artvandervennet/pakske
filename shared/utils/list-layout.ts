import type { ListSection, WishView } from '../schemas/list'
import { removedLast } from './wish-order'

/** One part of a list's page: the wishes without a group, or one group with its wishes. */
export interface ListBlock { section: ListSection | null, wishes: WishView[] }

/**
 * The page's blocks, in order: the wishes without a group first (always there, also when
 * empty), then every group, also an empty one. A wish whose `section` is not among `sections`
 * counts as without a group. Inside each block, the wishes that left the list come last
 * (`removedLast`).
 */
export function blocksOf(wishes: WishView[], sections: ListSection[]): ListBlock[] {
  const inSection = new Map<number, WishView[]>(sections.map(section => [section.id, []]))
  const loose: WishView[] = []
  for (const wish of wishes) {
    const block = wish.section === null ? undefined : inSection.get(wish.section)
    ;(block ?? loose).push(wish)
  }
  return [
    { section: null, wishes: removedLast(loose) },
    ...sections.map(section => ({ section, wishes: removedLast(inSection.get(section.id)!) })),
  ]
}

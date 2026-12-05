import type { ListSection, WishView } from '../schemas/list'
import { removedLast } from './wish-order'

/**
 * How many groups a list can have. Here, so the page can stop offering a new one where the server
 * would refuse it (server/domain/sections.ts).
 */
export const MAX_SECTIONS = 30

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

/**
 * The order of a list's page as one sequence of keys, `wish-<id>` and `section-<id>`: the wishes
 * without a group, then each group's key followed by its wishes. A wish belongs to the nearest
 * group key before it, or to none. An owner's edit mode moves things in this sequence and saves it.
 */
export type ListSequence = string[]

const wishKey = (id: number) => `wish-${id}`
const sectionKey = (id: number) => `section-${id}`
const isSection = (key: string) => key.startsWith('section-')
const idOf = (key: string) => Number(key.slice(key.indexOf('-') + 1))

/** The sequence of a page's blocks. */
export function sequenceOf(blocks: ListBlock[]): ListSequence {
  return blocks.flatMap(block => [
    ...(block.section ? [sectionKey(block.section.id)] : []),
    ...block.wishes.map(wish => wishKey(wish.id)),
  ])
}

/**
 * The page's blocks laid out from a sequence. A wish or a group the sequence doesn't have, such
 * as one that arrived while a move waited to be saved, comes after the ones it has, in the
 * block and the order the server gave it: that is where the server keeps what a save leaves out.
 * A key of something that is gone is skipped; a wish under a group that is gone has no group.
 */
export function blocksInSequence(sequence: ListSequence, wishes: WishView[], sections: ListSection[]): ListBlock[] {
  const wishById = new Map(wishes.map(wish => [wish.id, wish]))
  const sectionById = new Map(sections.map(section => [section.id, section]))
  const placed = new Map<number, number | null>()
  const order: ListSection[] = []
  let current: number | null = null
  for (const key of sequence) {
    const id = idOf(key)
    if (isSection(key)) {
      current = sectionById.has(id) ? id : null
      if (current !== null && !order.includes(sectionById.get(id)!)) order.push(sectionById.get(id)!)
    }
    else if (wishById.has(id) && !placed.has(id)) {
      placed.set(id, current)
    }
  }
  const rest = sections.filter(section => !order.includes(section))
  const laidOut = [
    ...[...placed].map(([id, section]) => ({ ...wishById.get(id)!, section })),
    ...wishes.filter(wish => !placed.has(wish.id)),
  ]
  return blocksOf(laidOut, [...order, ...rest])
}

/** The sequence with the wish moved to place `to`, counted in the sequence without the wish. */
export function moveWish(sequence: ListSequence, wishId: number, to: number): ListSequence {
  const next = sequence.filter(key => key !== wishKey(wishId))
  next.splice(Math.max(0, Math.min(to, next.length)), 0, wishKey(wishId))
  return next
}

/** Where a block starts and ends in the sequence: its wishes are at `start` up to `end`. */
function blockAround(sequence: ListSequence, index: number): { start: number, end: number } {
  let start = index
  while (start > 0 && !isSection(sequence[start - 1]!)) start--
  let end = index + 1
  while (end < sequence.length && !isSection(sequence[end]!)) end++
  return { start, end }
}

export type Step = 'top' | 'up' | 'down' | 'bottom'

/**
 * The sequence after one step of a wish, or null when the wish is there already. Up and down
 * step one place in the sequence: a wish at the top of a group steps over its heading into the
 * end of the block above, and a wish at the end of a block steps under the next heading. Top and
 * bottom are those of the wish's own block.
 */
export function wishStep(sequence: ListSequence, wishId: number, step: Step): ListSequence | null {
  const from = sequence.indexOf(wishKey(wishId))
  if (from === -1) return null
  const { start, end } = blockAround(sequence, from)
  // In the sequence without the wish, the block's wishes run from `start` up to `end - 1`.
  const to = { top: start, up: from - 1, down: from + 1, bottom: end - 1 }[step]
  if (to === from || to < 0 || to >= sequence.length) return null
  return moveWish(sequence, wishId, to)
}

/** The sequence cut into the wishes without a group and each group with its wishes, in order. */
function partsOf(sequence: ListSequence): { loose: ListSequence, sections: ListSequence[] } {
  const first = sequence.findIndex(isSection)
  const loose = first === -1 ? sequence : sequence.slice(0, first)
  const sections: ListSequence[] = []
  for (const key of first === -1 ? [] : sequence.slice(first)) {
    if (isSection(key)) sections.push([key])
    else sections.at(-1)!.push(key)
  }
  return { loose, sections }
}

/**
 * The sequence with a group and its wishes moved to place `to` among the groups, counted without
 * the group itself (0 is the first, under the wishes without a group), or null when it is there
 * already. The wishes without a group stay in front of every group.
 */
export function moveSection(sequence: ListSequence, sectionId: number, to: number): ListSequence | null {
  const { loose, sections } = partsOf(sequence)
  const from = sections.findIndex(part => part[0] === sectionKey(sectionId))
  if (from === -1) return null
  const [moved] = sections.splice(from, 1)
  const at = Math.max(0, Math.min(to, sections.length))
  if (at === from) return null
  sections.splice(at, 0, moved!)
  return [...loose, ...sections.flat()]
}

/** The sequence after one step of a group with its wishes among the groups, or null when it is there already. */
export function sectionStep(sequence: ListSequence, sectionId: number, step: Step): ListSequence | null {
  const { sections } = partsOf(sequence)
  const from = sections.findIndex(part => part[0] === sectionKey(sectionId))
  if (from === -1) return null
  const to = { top: 0, up: from - 1, down: from + 1, bottom: sections.length - 1 }[step]
  if (to < 0 || to >= sections.length) return null
  return moveSection(sequence, sectionId, to)
}

/** A group on screen while another is dragged: its key in the sequence and its box's top and bottom. */
export interface SectionStop { key: string, top: number, bottom: number }

/**
 * Where a dragged group lands for a pointer at `y`, given the other groups in the order on screen
 * (`stops`). It goes before the first of them whose middle is below the pointer, or after the
 * last: `to` is that place among the groups without the dragged one, as `moveSection` takes it,
 * counted by the stop's key, so it holds also if the page shows a group the sequence doesn't
 * have. -1 when there is no such place. `line` is where the drop line goes: on top of the first
 * group, halfway between two, or under the last. It is null where the group is already, since
 * dropping there changes nothing. A group can't land among the wishes without a group, nor inside
 * another group.
 */
export function sectionDrop(sequence: ListSequence, sectionId: number, stops: SectionStop[], y: number): { to: number, line: number | null } {
  const key = sectionKey(sectionId)
  const keys = sequence.filter(isSection)
  const here = keys.indexOf(key)
  if (here === -1) return { to: -1, line: null }
  const rest = keys.filter(other => other !== key)
  const stop = stops.findIndex(other => (other.top + other.bottom) / 2 > y)
  const to = stop === -1 ? rest.length : rest.indexOf(stops[stop]!.key)
  if (to === -1 || to === here || !stops.length) return { to, line: null }
  const line = stop === 0
    ? stops[0]!.top
    : stop === -1
      ? stops.at(-1)!.bottom
      : (stops[stop - 1]!.bottom + stops[stop]!.top) / 2
  return { to, line }
}

/** Where a group is, to say so: its place among the groups from 1, and how many groups there are. */
export function sectionPlaceOf(sequence: ListSequence, sectionId: number): { n: number, total: number } | null {
  const keys = sequence.filter(isSection)
  const index = keys.indexOf(sectionKey(sectionId))
  return index === -1 ? null : { n: index + 1, total: keys.length }
}

/**
 * The sequence with the wishes put at the end of a group, or of the wishes without a group
 * (`sectionId` null), in the order they have on screen. A wish the sequence doesn't have is skipped.
 */
export function putWishes(sequence: ListSequence, wishIds: number[], sectionId: number | null): ListSequence {
  const keys = new Set(wishIds.map(wishKey))
  const moving = sequence.filter(key => keys.has(key))
  const next = sequence.filter(key => !keys.has(key))
  const at = sectionId === null ? -1 : next.indexOf(sectionKey(sectionId))
  if (sectionId !== null && at === -1) return sequence
  const end = sectionId === null ? next.findIndex(isSection) : blockAround(next, at).end
  next.splice(end === -1 ? next.length : end, 0, ...moving)
  return next
}

/** What `PUT /api/lists/:token/order` takes: the wishes without a group, then each group with its wishes. */
export function orderBody(sequence: ListSequence): { wishIds: number[], sections: { id: number, wishIds: number[] }[] } {
  const { loose, sections } = partsOf(sequence)
  return {
    wishIds: loose.map(idOf),
    sections: sections.map(([key, ...wishes]) => ({ id: idOf(key!), wishIds: wishes.map(idOf) })),
  }
}

/**
 * The order to send, with the ids the server gave to rows added at the press (`real`, from
 * shared/utils/temp-ids.ts). A row the server refused, or that has no id yet, is left out, and a
 * refused group with the wishes under it: the server keeps what a save leaves out where it was.
 */
export function realOrder(body: ReturnType<typeof orderBody>, real: (id: number) => number | null): ReturnType<typeof orderBody> {
  const known = (id: number) => {
    const to = real(id)
    return to !== null && to >= 0 ? [to] : []
  }
  return {
    wishIds: body.wishIds.flatMap(known),
    sections: body.sections.flatMap(section => known(section.id).map(id => ({ id, wishIds: section.wishIds.flatMap(known) }))),
  }
}

/** Where a wish is, to say so: its group (null for none), its place in that block from 1, and the block's size. */
export function placeOf(sequence: ListSequence, wishId: number, sections: ListSection[]): { section: ListSection | null, n: number, total: number } | null {
  const index = sequence.indexOf(wishKey(wishId))
  if (index === -1) return null
  const { start, end } = blockAround(sequence, index)
  const heading = start > 0 ? idOf(sequence[start - 1]!) : null
  return {
    section: sections.find(section => section.id === heading) ?? null,
    n: index - start + 1,
    total: end - start,
  }
}

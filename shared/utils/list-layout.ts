import type { ListSection, ReceivedGift, WishView } from '../schemas/list'
import { gapBefore } from './drag-gap'
import { removedLast } from './wish-order'

/** Here so the page stops offering a new group where the server would refuse it (server/domain/sections.ts). */
export const MAX_SECTIONS = 30

export interface GotGift { wish: WishView, gift: ReceivedGift }
/** `got` is there only on the group of what an owner got. */
export interface ListBlock { section: ListSection | null, wishes: WishView[], got?: GotGift[] }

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

// No group in the database has it, and the ones that are still on their way have negative numbers.
export const GOT_SECTION = 0

/** Of a wish asked for more than once each gift is a row of its own, beside what is still wanted. */
export function gotGifts(wishes: WishView[]): GotGift[] {
  return wishes.flatMap(wish => (wish.role === 'owner' && wish.quantity !== 1 ? wish.got.map(gift => ({ wish, gift })) : []))
}

/** Moves what an owner got to a folded group at the end. Only for show: every wish keeps its own group. */
export function withGotLast(blocks: ListBlock[], filed: (id: number) => boolean, gifts: GotGift[], title: string): ListBlock[] {
  const split = new Set(gifts.map(({ wish }) => wish.id))
  const done = blocks.flatMap(block => block.wishes.filter(wish => filed(wish.id) && !split.has(wish.id)))
  if (done.length === 0 && gifts.length === 0) return blocks
  return [
    ...blocks.map(block => ({ ...block, wishes: block.wishes.filter(wish => !filed(wish.id)) })),
    { section: { id: GOT_SECTION, title, folded: true }, wishes: done, got: gifts },
  ]
}

export type ListSequence = string[]

const wishKey = (id: number) => `wish-${id}`
const sectionKey = (id: number) => `section-${id}`
const isSection = (key: string) => key.startsWith('section-')
const idOf = (key: string) => Number(key.slice(key.indexOf('-') + 1))

export function sequenceOf(blocks: ListBlock[]): ListSequence {
  return blocks.flatMap(block => [
    ...(block.section ? [sectionKey(block.section.id)] : []),
    ...block.wishes.map(wish => wishKey(wish.id)),
  ])
}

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

export function moveWish(sequence: ListSequence, wishId: number, to: number): ListSequence {
  const next = sequence.filter(key => key !== wishKey(wishId))
  next.splice(Math.max(0, Math.min(to, next.length)), 0, wishKey(wishId))
  return next
}

function blockAround(sequence: ListSequence, index: number): { start: number, end: number } {
  let start = index
  while (start > 0 && !isSection(sequence[start - 1]!)) start--
  let end = index + 1
  while (end < sequence.length && !isSection(sequence[end]!)) end++
  return { start, end }
}

export type Step = 'top' | 'up' | 'down' | 'bottom'

export function wishStep(sequence: ListSequence, wishId: number, step: Step): ListSequence | null {
  const from = sequence.indexOf(wishKey(wishId))
  if (from === -1) return null
  const { start, end } = blockAround(sequence, from)
  // In the sequence without the wish, the block's wishes run from `start` up to `end - 1`.
  const to = { top: start, up: from - 1, down: from + 1, bottom: end - 1 }[step]
  if (to === from || to < 0 || to >= sequence.length) return null
  return moveWish(sequence, wishId, to)
}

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

export function sectionStep(sequence: ListSequence, sectionId: number, step: Step): ListSequence | null {
  const { sections } = partsOf(sequence)
  const from = sections.findIndex(part => part[0] === sectionKey(sectionId))
  if (from === -1) return null
  const to = { top: 0, up: from - 1, down: from + 1, bottom: sections.length - 1 }[step]
  if (to < 0 || to >= sections.length) return null
  return moveSection(sequence, sectionId, to)
}

export interface SectionStop { key: string, top: number, bottom: number }

export function sectionDrop(sequence: ListSequence, sectionId: number, stops: SectionStop[], y: number): { to: number, stop: number } {
  const key = sectionKey(sectionId)
  const keys = sequence.filter(isSection)
  const stop = gapBefore(stops, y)
  if (!keys.includes(key)) return { to: -1, stop }
  const rest = keys.filter(other => other !== key)
  return { to: stop === stops.length ? rest.length : rest.indexOf(stops[stop]!.key), stop }
}

export function sectionPlaceOf(sequence: ListSequence, sectionId: number): { n: number, total: number } | null {
  const keys = sequence.filter(isSection)
  const index = keys.indexOf(sectionKey(sectionId))
  return index === -1 ? null : { n: index + 1, total: keys.length }
}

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

/** Puts back the wishes an order was made without, each at the end of its own group. */
export function withAside(sequence: ListSequence, aside: Pick<WishView, 'id' | 'section'>[]): ListSequence {
  return aside.reduce((next, wish) => {
    if (next.includes(wishKey(wish.id))) return next
    const known = wish.section !== null && next.includes(sectionKey(wish.section))
    return [...putWishes([...next, wishKey(wish.id)], [wish.id], known ? wish.section : null)]
  }, sequence)
}

export function orderBody(sequence: ListSequence): { wishIds: number[], sections: { id: number, wishIds: number[] }[] } {
  const { loose, sections } = partsOf(sequence)
  return {
    wishIds: loose.map(idOf),
    sections: sections.map(([key, ...wishes]) => ({ id: idOf(key!), wishIds: wishes.map(idOf) })),
  }
}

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

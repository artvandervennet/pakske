export interface Refused {
  text: string
  reason: string
  onField: boolean
  about?: string
}

export interface Drafts {
  held: Map<string, Refused[]>
  fields: Map<string, number>
}

export function createDrafts(): Drafts {
  return { held: new Map(), fields: new Map() }
}

export function giveBack(drafts: Drafts, place: string, refused: Refused) {
  drafts.held.set(place, [...(drafts.held.get(place) ?? []), refused])
}

export function takeBack(drafts: Drafts, place: string): Refused[] {
  const kept = drafts.held.get(place) ?? []
  drafts.held.delete(place)
  return kept
}

export function openField(drafts: Drafts, place: string) {
  drafts.fields.set(place, (drafts.fields.get(place) ?? 0) + 1)
}

export function closeField(drafts: Drafts, place: string) {
  const left = (drafts.fields.get(place) ?? 0) - 1
  if (left > 0) drafts.fields.set(place, left)
  else drafts.fields.delete(place)
}

export function unclaimed(drafts: Drafts): { place: string, refused: Refused[] }[] {
  return [...drafts.held].filter(([place]) => !drafts.fields.has(place)).map(([place, refused]) => ({ place, refused }))
}

export function aboveTyped(texts: string[], typed: string): string {
  return [...texts, ...(typed.trim() ? [typed] : [])].join('\n')
}

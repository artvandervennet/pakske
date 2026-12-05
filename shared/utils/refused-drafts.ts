/**
 * What someone typed and the server refused, kept above the field it was typed in: a buyer's
 * note, a wish typed in a + row. The field may be gone by the time the refusal comes (the card
 * folded, edit mode started), so the words wait here, per place (`notes:<wish>`,
 * `wishes:<group's key>`), until a field for that place takes them. A field that goes before the
 * words in it were sent again gives them back. While no field for a place is there, the page says
 * the refusal in a line of its own (`unclaimed`).
 *
 * No Vue in here, so the tests can drive it; the page keeps the state reactive.
 */
export interface Refused {
  text: string
  /** Why the server refused it, in the words that show beside the field. */
  reason: string
  /** Whether the reason is about the field itself, rather than the request. */
  onField: boolean
  /** What the field belongs to, for the page's line: the wish a note was on. */
  about?: string
}

export interface Drafts {
  held: Map<string, Refused[]>
  /** How many fields for each place are on the page now. */
  fields: Map<string, number>
}

export function createDrafts(): Drafts {
  return { held: new Map(), fields: new Map() }
}

/** Keeps refused words for `place`, after any it holds already. */
export function giveBack(drafts: Drafts, place: string, refused: Refused) {
  drafts.held.set(place, [...(drafts.held.get(place) ?? []), refused])
}

/** Hands a field everything kept for its place, oldest first, and forgets it. */
export function takeBack(drafts: Drafts, place: string): Refused[] {
  const kept = drafts.held.get(place) ?? []
  drafts.held.delete(place)
  return kept
}

/** A field for `place` is on the page now. */
export function openField(drafts: Drafts, place: string) {
  drafts.fields.set(place, (drafts.fields.get(place) ?? 0) + 1)
}

/** A field for `place` went. */
export function closeField(drafts: Drafts, place: string) {
  const left = (drafts.fields.get(place) ?? 0) - 1
  if (left > 0) drafts.fields.set(place, left)
  else drafts.fields.delete(place)
}

/** What is kept for a place that has no field on the page: the page says it instead. */
export function unclaimed(drafts: Drafts): { place: string, refused: Refused[] }[] {
  return [...drafts.held].filter(([place]) => !drafts.fields.has(place)).map(([place, refused]) => ({ place, refused }))
}

/** Refused words going back into a field, above what is typed there now. */
export function aboveTyped(texts: string[], typed: string): string {
  return [...texts, ...(typed.trim() ? [typed] : [])].join('\n')
}

/**
 * The arithmetic of a drag that makes room: while a row or a group is dragged, the items between
 * its old place and the place it will land move out of the way by the room it takes, so a gap
 * shows where it goes. Worked out from boxes measured once, at the pick-up, in the page's own
 * coordinates (so scrolling changes nothing), never from the screen while it moves.
 */

/** An item's box, top and bottom, as it was measured. */
export interface Span { top: number, bottom: number }

/**
 * The gap a pointer at `y` is at, among the boxes in order on screen: before the first box whose
 * middle is below it, or after the last one (`spans.length`).
 */
export function gapBefore(spans: Span[], y: number): number {
  const index = spans.findIndex(span => (span.top + span.bottom) / 2 > y)
  return index === -1 ? spans.length : index
}

/**
 * How far each of `count` other items moves, in order on screen: the dragged item was at gap
 * `from` among them and is over gap `at` now. Those between the two move by `slot`, up when it
 * goes down and down when it goes up; the rest stay.
 */
export function shiftsFor(count: number, from: number, at: number, slot: number): number[] {
  return Array.from({ length: count }, (_, index) => {
    if (at <= index && index < from) return slot
    if (from <= index && index < at) return -slot
    return 0
  })
}

/**
 * The room the dragged item takes: from its top to the top of the item under it, so the space
 * between them goes along; at the end, from the bottom of the item above; else its own height.
 */
export function slotOf(dragged: Span, next: Pick<Span, 'top'> | null, previous: Pick<Span, 'bottom'> | null): number {
  if (next) return next.top - dragged.top
  if (previous) return dragged.bottom - previous.bottom
  return dragged.bottom - dragged.top
}

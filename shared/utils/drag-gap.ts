export interface Span { top: number, bottom: number }

export function gapBefore(spans: Span[], y: number): number {
  const index = spans.findIndex(span => (span.top + span.bottom) / 2 > y)
  return index === -1 ? spans.length : index
}

export function shiftsFor(count: number, from: number, at: number, slot: number): number[] {
  return Array.from({ length: count }, (_, index) => {
    if (at <= index && index < from) return slot
    if (from <= index && index < at) return -slot
    return 0
  })
}

export function slotOf(dragged: Span, next: Pick<Span, 'top'> | null, previous: Pick<Span, 'bottom'> | null): number {
  if (next) return next.top - dragged.top
  if (previous) return dragged.bottom - previous.bottom
  return dragged.bottom - dragged.top
}

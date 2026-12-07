import type { Drafts, Refused } from '#shared/utils/refused-drafts'

/**
 * For a field whose words show at the press (a buyer's note, a + row): takes back what the server
 * refused of what was typed at `place`, also when the refusal came while the field wasn't there,
 * and gives back what it still holds of that when it goes before it was sent again (the card
 * folds, edit mode starts). While the field is there, the page doesn't say the refusal itself
 * (shared/utils/refused-drafts.ts).
 */
export function useRefusedDraft(options: {
  drafts: () => Drafts | undefined
  place: () => string | undefined
  /** Puts refused words, oldest first, back in the field with their reason. */
  take: (refused: Refused[]) => void
  /** What the field holds of refused words that weren't sent again. */
  held: () => Refused[]
}) {
  let at: { drafts: Drafts, place: string } | null = null
  let stop: (() => void) | undefined

  onMounted(() => {
    const drafts = options.drafts()
    const place = options.place()
    if (!drafts || place === undefined) return
    at = { drafts, place }
    openField(drafts, place)
    stop = watch(() => drafts.held.get(place)?.length ?? 0, (count) => {
      if (count) options.take(takeBack(drafts, place))
    }, { immediate: true })
  })

  onBeforeUnmount(() => {
    stop?.()
    if (!at) return
    for (const one of options.held()) giveBack(at.drafts, at.place, one)
    closeField(at.drafts, at.place)
  })
}

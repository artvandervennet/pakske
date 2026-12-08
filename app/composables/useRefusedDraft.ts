import type { Drafts, Refused } from '#shared/utils/refused-drafts'

export function useRefusedDraft(options: {
  drafts: () => Drafts | undefined
  place: () => string | undefined
  take: (refused: Refused[]) => void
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

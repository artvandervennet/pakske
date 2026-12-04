import type { WishChange } from '#shared/utils/wish-edit'

/**
 * Saving for an owner's row, where every field saves by itself. One per row, shared by the
 * title in the row's head and the fields under it, so the row has one "Saved" line and knows
 * whether anything is still on its way.
 *
 * `save` sends one field through the list's changes (useListChanges): the list shows it at the
 * press, and "Saved" says so then. It answers once the server did: null when it took it, or the
 * sentence to show beside the field when it didn't, and then "Saved" goes. It never throws, so a
 * field keeps what was typed.
 *
 * `run` is for a request that can't show before the server has it, such as a photo: it answers
 * after `refresh` (the list's own refresh) is done, so the row already shows what was saved.
 * Neither moves the focus.
 */
export function useWishSave(wishId: () => number, token: () => string, refresh: () => Promise<unknown>) {
  const { parse } = useApiError()
  const changes = injectListChanges()
  const url = (): string => `/api/lists/${token()}/wishes/${wishId()}`

  const inFlight = ref(0)
  const saved = ref(false)
  let savedTimer: ReturnType<typeof setTimeout> | undefined
  // What waits for the saves on their way, such as folding the row (see `whenSaved`).
  let afterSaves: (() => void) | null = null

  function saySaved() {
    saved.value = true
    clearTimeout(savedTimer)
    savedTimer = setTimeout(() => (saved.value = false), 2500)
  }

  // Counts a save while it is on its way. A failed one keeps the row open, with the reason beside
  // what was typed: whatever waited for the saves is dropped.
  async function track(work: () => Promise<string | null>): Promise<string | null> {
    inFlight.value++
    try {
      const reason = await work()
      if (reason) {
        afterSaves = null
        saved.value = false
      }
      return reason
    }
    finally {
      inFlight.value--
      if (!inFlight.value && afterSaves) {
        const next = afterSaves
        afterSaves = null
        next()
      }
    }
  }

  function run(request: () => Promise<unknown>, field?: string): Promise<string | null> {
    saved.value = false
    return track(async () => {
      try {
        await request()
        saySaved()
        await refresh()
        return null
      }
      catch (error) {
        const parsed = parse(error)
        return (field && parsed.fields[field]) || parsed.message
      }
    })
  }

  /** Sends one field, shown at once. A change that changes nothing sends nothing. */
  function save(change: WishChange | null): Promise<string | null> {
    if (!change) return Promise.resolve(null)
    const [field] = Object.keys(change)
    saySaved()
    return track(async () => {
      const failure = await changes.setWish(wishId(), change)
      if (failure === null) return null
      const parsed = parse(failure)
      return (field && parsed.fields[field]) || parsed.message
    })
  }

  /** Runs `next` once every save on its way worked; drops it when one fails. */
  function whenSaved(next: () => void) {
    if (inFlight.value) afterSaves = next
    else next()
  }

  onBeforeUnmount(() => clearTimeout(savedTimer))

  return { url, run, save, whenSaved, saved: readonly(saved), busy: computed(() => inFlight.value > 0) }
}

export type WishSave = ReturnType<typeof useWishSave>

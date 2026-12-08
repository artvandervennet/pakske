import type { WishChange } from '#shared/utils/wish-edit'

export function useWishSave(wishId: () => number, token: () => string, refresh: () => Promise<unknown>) {
  const { parse } = useApiError()
  const changes = injectListChanges()
  const url = (): string => `/api/lists/${token()}/wishes/${wishId()}`

  const inFlight = ref(0)
  const saved = ref(false)
  let savedTimer: ReturnType<typeof setTimeout> | undefined
  let afterSaves: (() => void) | null = null

  function saySaved() {
    saved.value = true
    clearTimeout(savedTimer)
    savedTimer = setTimeout(() => (saved.value = false), 2500)
  }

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

  function whenSaved(next: () => void) {
    if (inFlight.value) afterSaves = next
    else next()
  }

  onBeforeUnmount(() => clearTimeout(savedTimer))

  return { url, run, save, whenSaved, saved: readonly(saved), busy: computed(() => inFlight.value > 0) }
}

export type WishSave = ReturnType<typeof useWishSave>

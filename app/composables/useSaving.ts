import type { WishChange } from '#shared/utils/wish-edit'

/**
 * How the fields of an opened wish or idea save: one count of what is on its way, the word
 * "saved" once it is, and the reason beside the field when it is refused. `set` and
 * `removeImage` answer with what went wrong, or null. With words in `undoing`, `set` holds the
 * change back for as long as it can be undone.
 */
export function useSaving(options: {
  url: () => string
  set: (change: WishChange, undoing?: string) => Promise<unknown>
  removeImage: () => Promise<unknown>
  refresh: () => Promise<unknown>
}) {
  const { parse } = useApiError()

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
        await options.refresh()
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
      const failure = await options.set(change)
      if (failure === null) return null
      const parsed = parse(failure)
      return (field && parsed.fields[field]) || parsed.message
    })
  }

  /** Not counted as on its way: the wish can be folded while the removal can still be undone. */
  async function remove(change: WishChange, undoing: string): Promise<string | null> {
    const failure = await options.set(change, undoing)
    return failure === null ? null : parse(failure).message
  }

  async function removeImage(): Promise<string | null> {
    const failure = await options.removeImage()
    return failure === null ? null : parse(failure).message
  }

  function whenSaved(next: () => void) {
    if (inFlight.value) afterSaves = next
    else next()
  }

  onBeforeUnmount(() => clearTimeout(savedTimer))

  return { url: options.url, remove, removeImage, run, save, whenSaved, saved: readonly(saved), busy: computed(() => inFlight.value > 0) }
}

export type WishSave = ReturnType<typeof useSaving>

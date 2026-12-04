import type { WishView } from '#shared/schemas/list'

/**
 * "I'm giving this", for one wish. A row has one of these, shared by its two controls: the box
 * or the count at the start of the folded row (WishTick) and the button or the stepper in the
 * opened card (WishGive). So both show the same number and the same refusal.
 *
 * A press shows its number at once and the server hears of it behind it; a refusal or a failure
 * takes the number back to what the server took last, with the words that say why.
 *
 * A buyer can't take more than is left. An owner is never shown what is left: their controls
 * stay open, they are warned before every increase (before anything shows), and a refusal names
 * nobody and gives no number.
 *
 * `changed` runs once the last change on its way was saved, and after a refusal; 'gone' when the
 * wish no longer exists, so the page can say so if the row disappears. `servedAt` is when the
 * list the page has was asked for (syncStamp): a new one is a list that came in.
 *
 * `list` is the page's changes (useListChanges). A wish that was just added has a local id: its
 * request waits for the real one (`real`). Each request is counted there (`track`), so leaving
 * the list waits for it.
 */
export function useWishTick(wish: () => WishView, token: () => string, changed: (reason?: 'gone') => void, servedAt: () => number, list: {
  real: (id: number) => Promise<number | null>
  track: <T>(work: Promise<T>) => Promise<T>
}) {
  const { t } = useI18n()
  const { parse } = useApiError()
  const askWarning = useTickWarning()
  const { choiceFor } = useBuyAnonymously()

  const messageId = computed(() => `wish-${wish().id}-tick-message`)

  // A press shows at once and its request goes out behind it, one at a time (createTickSync in
  // shared/utils/tick-sync.ts). `version` moves whenever what it shows may have changed.
  const version = ref(0)
  // Bumped when a refused or failed request took the number back, so the row's tick can stop
  // the landing it started at the press (WishTick).
  const rollbacks = ref(0)
  // A request was saved while another waited behind it, so the list wasn't fetched for it yet.
  let savedUnseen = false
  const sync = createTickSync(
    async (target) => {
      const id = await list.real(wish().id)
      if (id === null) throw NOT_FOUND
      const current = wish()
      const url = `/api/lists/${token()}/wishes/${id}/purchase`
      if (target === 0) return $fetch(url, { method: 'DELETE' })
      // Giving without a name goes along only when the person chose it with this wish's own
      // switch; otherwise the server applies the account's setting (tickBody). The choice is read
      // when the request goes out, so one made while another request was on its way goes along.
      return $fetch(url, { method: 'PUT', body: tickBody(current, target, choiceFor(current.id)) })
    },
    {
      changed: () => version.value++,
      // The list is fetched again once nothing more is on its way: until then it would only bring
      // numbers the page is about to change.
      saved: () => {
        if (sync.syncing) savedUnseen = true
        else {
          savedUnseen = false
          changed()
        }
      },
      failed: onFailed,
    },
  )
  const mine = computed(() => {
    void version.value
    const current = wish()
    return current.role === 'anon' ? 0 : sync.shown(current.mine)
  })
  /** Asked for once: a box, or a button that is pressed or not. Otherwise a number. */
  const once = computed(() => wish().quantity === 1)
  // The most this person can have: for a buyer their own plus what is left (tickCeiling). Null
  // for an unlimited wish.
  const ceiling = computed(() => tickCeiling(wish()))

  const message = ref('')
  // The tick state a refusal is about. A refusal asks for a refresh, and that refresh brings the
  // state it refers to (null until then); the message goes once a later refresh changes it.
  // Both follow a list that arrived (`servedAt`), never a new wish object alone: a change on
  // its way elsewhere on the wish (its title, a note) gives it one without new numbers. After
  // the render, so `wish` is the one from that list.
  let messageState: string | null = null
  watch(servedAt, (at) => {
    sync.refreshed(at)
    if (!message.value) return
    const state = tickState(wish())
    if (messageState === null) messageState = state
    else if (state !== messageState) message.value = ''
  }, { flush: 'post' })

  // Until the page is hydrated a tap does nothing, and a box would tick itself without asking,
  // so the box is really disabled until then.
  const hydrated = ref(false)
  onMounted(() => {
    hydrated.value = true
  })

  // Only until the page is hydrated: a request on its way doesn't hold the controls, since the
  // next press is kept and sent after it.
  const blocked = computed(() => !hydrated.value)
  const canLower = computed(() => mine.value > 0)
  const raisable = computed(() => canRaise(wish(), mine.value))
  /** Nothing to do here now: none of their own to take back, and none left to take. */
  const unavailable = computed(() => !canLower.value && !raisable.value)

  // A refused or failed request: the number is back at what the server took last (createTickSync)
  // and the words say why, as they always did.
  function onFailed(error: unknown) {
    rollbacks.value++
    const { code, message: sentence } = parse(error)
    const refusal = tickRefusal(code, once.value)
    if (refusal) {
      message.value = t(refusal.key)
      messageState = null
      savedUnseen = false
      // A buyer who bought a removed wish keeps its row; for everyone else it goes.
      changed(refusal.gone ? 'gone' : undefined)
    }
    else if (savedUnseen) {
      // A request before this one was saved and the list hasn't been fetched since: the row
      // (its edge, who gives, the switch) still shows the list from before the press.
      message.value = sentence
      messageState = null
      savedUnseen = false
      changed()
    }
    else {
      message.value = sentence
      messageState = tickState(wish())
    }
  }

  // An owner's warning is open: a second press must not open it again behind the first.
  let asking = false

  // True when the change shows, which is at once, or after an owner said yes to the warning:
  // nothing shows before that. The request follows by itself.
  async function setMine(target: number): Promise<boolean> {
    if (blocked.value || asking) return false
    if (target > mine.value && !raisable.value) return false
    if (target < mine.value && !canLower.value) return false
    if (needsWarning(wish(), mine.value, target)) {
      asking = true
      try {
        if (!(await askWarning(wish().title))) return false
      }
      finally {
        asking = false
      }
    }
    message.value = ''
    void list.track(sync.want(target))
    return true
  }

  /**
   * Sends this person's number again, with the choice to give without a name that was just made
   * with the wish's switch (WishBuyerDetails). False when it was refused or failed; the words for
   * that are the tick's own.
   */
  function resend(): Promise<boolean> {
    if (mine.value === 0) return Promise.resolve(true)
    message.value = ''
    return list.track(sync.want(mine.value, true))
  }

  /** One more, for the count at the start of a row and the stepper's +. */
  const more = () => setMine(mine.value + 1)
  /** One fewer, for the stepper's −. */
  const less = () => setMine(mine.value - 1)
  /** Give it or take that back, for a wish asked for once. */
  const flip = () => setMine(mine.value > 0 ? 0 : 1)

  /** The number in words, for screen readers: "Je geeft er 2 van 3". An owner has, a buyer gives. */
  const countWords = computed(() => {
    const own = wish().role === 'owner'
    if (ceiling.value === null) return t(own ? 'tick.ownCount' : 'tick.count', { n: mine.value })
    return t(own ? 'tick.ownCountOf' : 'tick.countOf', { n: mine.value, quantity: ceiling.value })
  })

  // The id of the refusal while there is one, for the controls' aria-describedby.
  const describedBy = computed(() => (message.value ? messageId.value : undefined))

  // One object whose fields read as plain values, so a component can take it as a prop.
  return reactive({ mine, once, ceiling, hydrated, blocked, canLower, raisable, unavailable, message, messageId, describedBy, countWords, rollbacks, more, less, flip, resend })
}

export type WishTickState = ReturnType<typeof useWishTick>

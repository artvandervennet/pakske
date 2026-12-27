import type { WishView } from '#shared/schemas/list'

export function useWishTick(wish: () => WishView, token: () => string, changed: (reason?: 'gone') => void, servedAt: () => number, list: {
  real: (id: number) => Promise<number | null>
  track: <T>(work: Promise<T>) => Promise<T>
}) {
  const { t } = useI18n()
  const { parse } = useApiError()
  const askWarning = useTickWarning()
  const spoiler = useSpoilerTold()
  const { choiceFor } = useBuyAnonymously()
  const { dayFor } = useGiveDay()

  const messageId = computed(() => `wish-${wish().id}-tick-message`)

  const version = ref(0)
  const rollbacks = ref(0)
  let savedUnseen = false
  const sync = createTickSync(
    async (target) => {
      const id = await list.real(wish().id)
      if (id === null) throw NOT_FOUND
      const current = wish()
      const wishUrl = `/api/lists/${token()}/wishes/${id}`
      if (current.role === 'owner') return $fetch(`${wishUrl}/received`, { method: 'PUT', body: tickBody(current, target, undefined) })
      const url = `${wishUrl}/purchase`
      if (target === 0) return $fetch(url, { method: 'DELETE' })
      // The choice is read when the request goes out, so one made while another request was on its
      // way goes along.
      return $fetch(url, { method: 'PUT', body: tickBody(current, target, choiceFor(current.id), dayFor(current.id)) })
    },
    {
      changed: () => version.value++,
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
  const once = computed(() => wish().quantity === 1)
  const ceiling = computed(() => tickCeiling(wish()))

  const message = ref('')
  // Follows a list that arrived (`servedAt`), never a new wish object alone: a change on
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

  const blocked = computed(() => !hydrated.value)
  const canLower = computed(() => mine.value > 0)
  const raisable = computed(() => canRaise(wish(), mine.value))
  const unavailable = computed(() => !canLower.value && !raisable.value)

  function onFailed(error: unknown) {
    rollbacks.value++
    const { code, message: sentence } = parse(error)
    const refusal = tickRefusal(code, once.value)
    if (refusal) {
      message.value = t(refusal.key)
      messageState = null
      savedUnseen = false
      changed(refusal.gone ? 'gone' : undefined)
    }
    else if (savedUnseen) {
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

  let asking = false

  async function setMine(target: number): Promise<boolean> {
    if (blocked.value || asking) return false
    if (target > mine.value && !raisable.value) return false
    if (target < mine.value && !canLower.value) return false
    const question = tickQuestion(wish(), mine.value, target, spoiler.told())
    if (question) {
      asking = true
      try {
        if (!(await askWarning(wish().title, question))) return false
        if (question === 'spoiler') spoiler.tell()
      }
      finally {
        asking = false
      }
    }
    message.value = ''
    void list.track(sync.want(target))
    return true
  }

  function resend(): Promise<boolean> {
    if (mine.value === 0) return Promise.resolve(true)
    message.value = ''
    return list.track(sync.want(mine.value, true))
  }

  const more = () => setMine(mine.value + 1)
  const less = () => setMine(mine.value - 1)
  const flip = () => setMine(mine.value > 0 ? 0 : 1)

  const countWords = computed(() => {
    const own = wish().role === 'owner'
    if (ceiling.value === null) return t(own ? 'tick.ownCount' : 'tick.count', { n: mine.value })
    return t(own ? 'tick.ownCountOf' : 'tick.countOf', { n: mine.value, quantity: ceiling.value })
  })

  const describedBy = computed(() => (message.value ? messageId.value : undefined))

  return reactive({ mine, once, ceiling, hydrated, blocked, canLower, raisable, unavailable, message, messageId, describedBy, countWords, rollbacks, more, less, flip, resend })
}

export type WishTickState = ReturnType<typeof useWishTick>

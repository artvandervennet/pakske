import type { ListSection, WishView } from '#shared/schemas/list'
import type { ListSequence } from '#shared/utils/list-layout'

export interface RowControl {
  settle: () => Promise<boolean>
}

export function useListEdit(options: {
  token: () => string
  wishes: () => WishView[]
  sections: () => ListSection[]
  refresh: () => Promise<unknown>
  open: Set<number>
  rows: Map<number, RowControl>
  removeWishes: (wishIds: number[], clearForBuyers: boolean) => Promise<unknown>
  real: (id: number) => number | null
  /** Wishes that are not put in order here: what the owner already got. They keep their group. */
  aside: (wish: WishView) => boolean
}) {
  const { t } = useI18n()
  const { parse } = useApiError()
  const undo = useUndo()

  const editing = ref(false)
  const selected = reactive(new Set<number>())
  const error = ref('')
  const orderError = ref('')
  const holding = ref(0)
  const busy = computed(() => holding.value > 0)
  let reporting = 0

  function reports<T>(work: Promise<T>): Promise<T> {
    reporting++
    const done = () => reporting--
    void work.then(done, done)
    return work
  }

  async function hold<T>(work: () => Promise<T>): Promise<T> {
    holding.value++
    try {
      return await work()
    }
    finally {
      holding.value--
    }
  }

  const order = ref<ListSequence>([])
  const served = () => sequenceOf(blocksOf(options.wishes().filter(wish => !options.aside(wish)), options.sections()))
  let saveTimer: ReturnType<typeof setTimeout> | undefined
  let saving: Promise<void> = Promise.resolve()
  const unsaved = ref(0)
  watch(() => served().join(), () => {
    if (!unsaved.value) order.value = served()
  }, { immediate: true })

  function move(id: number, to: number) {
    order.value = moveWish(order.value, id, to)
  }

  function arrange(next: ListSequence) {
    order.value = next
  }

  function saveOrder(saveOptions: { delay?: number } = {}) {
    // The order on screen leaves out what is being deleted: undone after this save, a group
    // would come back empty.
    void undo.commit()
    if (saveTimer === undefined) unsaved.value++
    clearTimeout(saveTimer)
    saveTimer = setTimeout(sendOrder, saveOptions.delay ?? 0)
  }

  function flushOrder() {
    if (saveTimer === undefined) return
    clearTimeout(saveTimer)
    sendOrder()
  }

  function queue<T>(work: () => Promise<T>): Promise<T> {
    flushOrder()
    const result = saving.then(work)
    saving = result.then(() => {}, () => {})
    return result
  }

  async function orderSaved() {
    flushOrder()
    let last: Promise<void> | undefined
    while (last !== saving) {
      last = saving
      await last
    }
    await nextTick()
  }

  function sendOrder() {
    saveTimer = undefined
    // One save at a time, in the order they were made: each sends the whole order as it is when
    // it goes out. By then a wish or a group added before the move has its real id: the request
    // that adds it is earlier in this line. One the server refused is left out (realOrder).
    saving = saving.then(async () => {
      const body = realOrder(orderBody(withAside(order.value, options.wishes().filter(options.aside))), options.real)
      try {
        // An empty list has nothing to put in order, and the server refuses an empty order.
        if (body.wishIds.length || body.sections.length) await $fetch<unknown>(`/api/lists/${options.token()}/order`, { method: 'PUT', body })
        orderError.value = ''
      }
      catch {
        orderError.value = t('listEdit.orderFailed')
      }
      finally {
        unsaved.value--
        if (!unsaved.value) {
          await options.refresh()
          if (!unsaved.value) order.value = served()
        }
      }
    })
  }

  const chosen = () => options.wishes().filter(wish => selected.has(wish.id))

  async function enter(wishId?: number): Promise<boolean> {
    // A field in an open row that still has the focus, as when a finger holds another row, is
    // left first, so what was typed in it is saved rather than folded away.
    const active = document.activeElement
    if (active instanceof HTMLElement && active.closest('.wish-row.open')) {
      active.blur()
      await nextTick()
    }
    for (const id of [...options.open]) {
      const row = options.rows.get(id)
      if (row && !(await row.settle())) return false
    }
    options.open.clear()
    if (!editing.value) {
      selected.clear()
      if (!reporting) error.value = ''
      orderError.value = ''
    }
    editing.value = true
    if (wishId !== undefined) selected.add(wishId)
    return true
  }

  function leave() {
    flushOrder()
    editing.value = false
    selected.clear()
    if (!reporting) error.value = ''
  }

  function toggle(id: number, on: boolean) {
    if (on) selected.add(id)
    else selected.delete(id)
    error.value = ''
  }

  async function deleteSelected(how: { clearForBuyers?: boolean } = {}): Promise<void> {
    const wishIds = chosen().map(wish => wish.id)
    if (!wishIds.length) return
    error.value = ''
    selected.clear()
    const failure = await reports(options.removeWishes(wishIds, how.clearForBuyers === true))
    if (failure === null) return
    error.value = parse(failure).message
    if (!editing.value) return
    for (const id of wishIds) {
      if (options.wishes().some(wish => wish.id === id)) selected.add(id)
    }
  }

  const orderPending = computed(() => unsaved.value > 0)

  function swap(kind: 'wish' | 'section', from: number, to: number | null) {
    const key = `${kind}-${from}`
    if (order.value.includes(key) && (to !== null || kind === 'wish')) order.value = order.value.flatMap(other => (other !== key ? [other] : to === null ? [] : [`${kind}-${to}`]))
    if (kind === 'wish' && selected.delete(from) && to !== null) selected.add(to)
  }

  return { editing, selected, error, orderError, busy, hold, reports, queue, chosen, enter, leave, toggle, deleteSelected, order, orderPending, move, arrange, saveOrder, orderSaved, swap }
}

export type ListEdit = ReturnType<typeof useListEdit>

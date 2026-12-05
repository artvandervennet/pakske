import type { ListSection, WishView } from '#shared/schemas/list'
import type { ListSequence } from '#shared/utils/list-layout'

/** What the page can ask of an open row (WishRow exposes it). */
export interface RowControl {
  /** Waits for the row's saves; false, with the focus on the field, when one failed. */
  settle: () => Promise<boolean>
}

/**
 * An owner's edit mode on their list: choose wishes to delete or share, and move them. Starting
 * it folds the open rows, the way folding them by hand does: it waits for their saves, and a row
 * holding a failed save stays open and keeps edit mode from starting. It also runs on a list
 * without wishes, where the page still offers to delete the list, and stays on when the last
 * wish is deleted.
 * `order` is the order the page shows while editing, as a sequence of wishes and groups
 * (shared/utils/list-layout.ts). A move shows at once and is saved whole, every wish with its
 * group; a save that fails says so and puts the list back in the server's order.
 */
export function useListEdit(options: {
  token: () => string
  wishes: () => WishView[]
  sections: () => ListSection[]
  refresh: () => Promise<unknown>
  open: Set<number>
  rows: Map<number, RowControl>
  /** Deletes wishes at the press (useListChanges); null once the server did, else what went wrong. */
  removeWishes: (wishIds: number[], clearForBuyers: boolean) => Promise<unknown>
  /**
   * The id the server gave a wish or a group that was added at the press, null when it refused
   * it, else the id itself (useListChanges `current`): a save sends no local id.
   */
  real: (id: number) => number | null
}) {
  const { t } = useI18n()
  const { parse } = useApiError()

  const editing = ref(false)
  const selected = reactive(new Set<number>())
  const error = ref('')
  // A failed order save, said in the bar and also above the list when edit mode has ended.
  const orderError = ref('')
  // How many requests that change the list are on their way, counted so the one that ends first
  // doesn't free the page while another still runs. While any is, nothing moves and no other
  // such request starts (`hold`).
  const holding = ref(0)
  const busy = computed(() => holding.value > 0)
  // How many requests whose refusal goes in `error` are on their way. The page says `error` also
  // once edit mode has ended, so ending or starting it again doesn't clear it while one may still
  // be refused.
  let reporting = 0

  /** Counts `work` as a request whose refusal goes in `error`, until it is answered. */
  function reports<T>(work: Promise<T>): Promise<T> {
    reporting++
    const done = () => reporting--
    void work.then(done, done)
    return work
  }

  /** Runs a request that changes the list, with the page busy until it is done. */
  async function hold<T>(work: () => Promise<T>): Promise<T> {
    holding.value++
    try {
      return await work()
    }
    finally {
      holding.value--
    }
  }

  // The order on screen follows the server's, except while a move is waiting to be saved. It
  // follows a group that is made, moved or deleted and a wish added into a group as well.
  const order = ref<ListSequence>([])
  const served = () => sequenceOf(blocksOf(options.wishes(), options.sections()))
  let saveTimer: ReturnType<typeof setTimeout> | undefined
  let saving: Promise<void> = Promise.resolve()
  const unsaved = ref(0)
  watch(() => served().join(), () => {
    if (!unsaved.value) order.value = served()
  }, { immediate: true })

  /** Moves a wish to place `to` in the order on screen, counted without the wish (0 is the top). */
  function move(id: number, to: number) {
    order.value = moveWish(order.value, id, to)
  }

  /** Shows a new order, made with the helpers of shared/utils/list-layout.ts. */
  function arrange(next: ListSequence) {
    order.value = next
  }

  /** Saves the order on screen, now or after `delay` ms without another call. */
  function saveOrder(saveOptions: { delay?: number } = {}) {
    if (saveTimer === undefined) unsaved.value++
    clearTimeout(saveTimer)
    saveTimer = setTimeout(sendOrder, saveOptions.delay ?? 0)
  }

  /** Sends a save that is still waiting for its delay, such as when edit mode ends. */
  function flushOrder() {
    if (saveTimer === undefined) return
    clearTimeout(saveTimer)
    sendOrder()
  }

  /**
   * Sends a save that is waiting and resolves once every save is done and the list refreshed. A
   * request that changes groups (a new one, a delete, `folded`) waits for this first, so the
   * order it finds is the one on screen and the two don't overwrite each other.
   */
  /**
   * Runs a request that changes the groups in line with the order's saves, after a move made
   * before it and before one made after it, so the server gets them in the order they were made.
   * Answers with the request's own answer.
   */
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
      const body = realOrder(orderBody(order.value), options.real)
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
          // A move made while the list was refreshing is still waiting to be saved: keep it.
          if (!unsaved.value) order.value = served()
        }
      }
    })
  }

  /** The chosen wishes that are still on the list: one may have gone since it was chosen. */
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

  /**
   * Deletes the chosen wishes, each the way a single delete goes. Edit mode stays on. With
   * `clearForBuyers` they are gone at once for whoever ticked them too. They go at the press; a
   * refusal brings them back where they were, chosen again while edit mode is on, and says why.
   */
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

  /** True while a move waits to be saved: the page keeps showing `order` until then. */
  const orderPending = computed(() => unsaved.value > 0)

  /**
   * A wish or a group added at the press got its real id (`to`), or was refused (null): the order
   * on screen and the chosen wishes follow it, so it stays where it was moved and stays chosen. A
   * refused group keeps its place in the order until the next save leaves it out, with what is
   * under it, so those wishes don't join the group above it.
   */
  function swap(kind: 'wish' | 'section', from: number, to: number | null) {
    const key = `${kind}-${from}`
    if (order.value.includes(key) && (to !== null || kind === 'wish')) order.value = order.value.flatMap(other => (other !== key ? [other] : to === null ? [] : [`${kind}-${to}`]))
    if (kind === 'wish' && selected.delete(from) && to !== null) selected.add(to)
  }

  return { editing, selected, error, orderError, busy, hold, reports, queue, chosen, enter, leave, toggle, deleteSelected, order, orderPending, move, arrange, saveOrder, orderSaved, swap }
}

export type ListEdit = ReturnType<typeof useListEdit>

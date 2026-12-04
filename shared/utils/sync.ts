/**
 * How a change reaches the server while the page already shows it: a tick (tick-sync.ts), a
 * title, a note, a link, or a wish, a group or a note that goes away (a removal is the value
 * `true`). One of these per thing that changes.
 *
 * A change shows at once and the request goes out behind it. One request is on its way at a
 * time: changes made meanwhile are kept, and only the last of them goes out when the running
 * request ends, so the server never gets two values at once that could arrive the wrong way
 * round. A refused or failed request takes the value back to what the server took last. While
 * anything is on its way, a list that comes in shows the change as it was asked for, not the
 * older value the server had; once nothing is, the list is the truth again.
 *
 * What waits behind a refused request is sent anyway: it is the last thing the person asked for,
 * so the refusal of an earlier value says nothing about it (a title typed after an empty one
 * was refused). The requests that waited for it are judged by its answer. A tick drops it
 * instead (`refusalDropsWaiting`), since its refusals are about the number more than about the
 * request.
 *
 * No Vue in here: `changed` says when `shown` may give another answer, so a composable can
 * follow it, and the tests can drive it with requests of their own.
 */
export interface Sync<T> {
  /** The value to show, given the one the list has. */
  shown: (server: T) => T
  /** The value the page shows instead of the list's, or null when the list's counts. */
  readonly held: { value: T } | null
  /**
   * Shows `target` and sends it. `again` sends it even when it is what the server has, for a
   * choice that goes along with the value (giving without a name). True once a request that
   * carries it was saved, false when that request was refused or failed.
   */
  want: (target: T, again?: boolean) => Promise<boolean>
  /**
   * A list came in. Once nothing is on its way its values count again, if it was asked for
   * after the server took the last change (`at`, from `syncStamp`): an older one doesn't have it.
   */
  refreshed: (at?: number) => void
  /** Whether a request is on its way or waiting. */
  readonly syncing: boolean
}

let clock = 0
/**
 * A moment, for comparing when a list was asked for with when a change was saved. Larger is
 * later; it counts, it doesn't tell the time.
 */
export function syncStamp(): number {
  return ++clock
}

type Waiter = (saved: boolean) => void

export function createSync<T>(
  send: (target: T) => Promise<unknown>,
  hooks: {
    changed: () => void
    /** After each saved request; `syncing` is already false when it was the last one. */
    saved: (target: T) => void
    failed: (error: unknown) => void
  },
  options: {
    refusalDropsWaiting?: boolean
    /** Whether two values are the same, for values that aren't plain ones (the links of a wish). */
    same?: (a: T, b: T) => boolean
    /**
     * The value the server took, from what it answered: a row added at the press takes the id
     * the server gave it, and shows with that one until a list that has the row comes in.
     */
    took?: (target: T, answer: unknown) => T
  } = {},
): Sync<T> {
  const same = options.same ?? Object.is
  // What the person asked for last, until the requests behind it are done.
  let wanted: { value: T } | null = null
  // What the server took last, and when, until a list that has it comes in.
  let confirmed: { value: T, at: number } | null = null
  let running: { target: T, waiters: Waiter[] } | null = null
  let waiting: { target: T, again: boolean, waiters: Waiter[] } | null = null

  function start(target: T, waiters: Waiter[]) {
    running = { target, waiters }
    // A request that throws before it is sent fails like one the server refused.
    Promise.resolve().then(() => send(target)).then(
      (answer) => {
        const done = running!
        const value = options.took ? options.took(target, answer) : target
        confirmed = { value, at: syncStamp() }
        const next = waiting
        waiting = null
        running = null
        if (next && (next.again || !same(next.target, target))) start(next.target, next.waiters)
        else {
          wanted = null
          for (const waiter of next?.waiters ?? []) waiter(true)
        }
        for (const waiter of done.waiters) waiter(true)
        hooks.saved(value)
        hooks.changed()
      },
      (error: unknown) => {
        const next = waiting
        const waiters = [...running!.waiters, ...(next?.waiters ?? [])]
        running = null
        waiting = null
        if (next && !options.refusalDropsWaiting) return start(next.target, waiters)
        wanted = null
        hooks.failed(error)
        hooks.changed()
        for (const waiter of waiters) waiter(false)
      },
    )
  }

  return {
    shown: server => (wanted ?? confirmed ?? { value: server }).value,
    get held() {
      const value = wanted ?? confirmed
      return value && { value: value.value }
    },
    want(target, again = false) {
      wanted = { value: target }
      hooks.changed()
      return new Promise<boolean>((resolve) => {
        if (running) waiting = { target, again: again || (waiting?.again ?? false), waiters: [...(waiting?.waiters ?? []), resolve] }
        else start(target, [resolve])
      })
    },
    refreshed(at = Number.POSITIVE_INFINITY) {
      if (running || waiting) return
      if (confirmed && at < confirmed.at) return
      confirmed = null
      hooks.changed()
    },
    get syncing() {
      return running !== null || waiting !== null
    },
  }
}

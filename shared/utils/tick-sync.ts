/**
 * How a tick reaches the server while the page already shows it (useWishTick.ts).
 *
 * A press shows its number at once and the request goes out behind it. One request per wish is
 * on its way at a time: presses made meanwhile are kept, and only the last of them goes out when
 * the running request ends, so the server never gets two numbers at once that could arrive the
 * wrong way round. A refused or failed request takes the number back to what the server took
 * last, and drops what was waiting behind it. While anything is on its way, a list that comes in
 * shows the person's own number as they asked for it, not the older one the server had; once
 * nothing is, the list is the truth again.
 *
 * No Vue in here: `changed` says when `shown` may give another answer, so the composable can
 * follow it, and the tests can drive it with requests of their own.
 */
export interface TickSync {
  /** The number to show, given the list's own number for this person. */
  shown: (server: number) => number
  /**
   * Shows `target` and sends it. `again` sends it even when it is what the server has, for a
   * choice that goes along with the number (giving without a name). True once a request that
   * carries it was saved, false when that request was refused or failed.
   */
  want: (target: number, again?: boolean) => Promise<boolean>
  /** The list came in with new numbers: once nothing is on its way, they count again. */
  refreshed: () => void
  /** Whether a request is on its way or waiting. */
  readonly syncing: boolean
}

type Waiter = (saved: boolean) => void

export function createTickSync(
  send: (target: number) => Promise<unknown>,
  hooks: {
    changed: () => void
    /** After each saved request; `syncing` is already false when it was the last one. */
    saved: (target: number) => void
    failed: (error: unknown) => void
  },
): TickSync {
  // What the person asked for last, until the requests behind it are done.
  let wanted: number | null = null
  // What the server took last, until a list that has it comes in.
  let confirmed: number | null = null
  let running: { target: number, waiters: Waiter[] } | null = null
  let waiting: { target: number, again: boolean, waiters: Waiter[] } | null = null

  function start(target: number, waiters: Waiter[]) {
    running = { target, waiters }
    // A request that throws before it is sent fails like one the server refused.
    Promise.resolve().then(() => send(target)).then(
      () => {
        const done = running!
        confirmed = target
        const next = waiting
        waiting = null
        running = null
        if (next && (next.again || next.target !== target)) start(next.target, next.waiters)
        else {
          wanted = null
          for (const waiter of next?.waiters ?? []) waiter(true)
        }
        for (const waiter of done.waiters) waiter(true)
        hooks.saved(target)
        hooks.changed()
      },
      (error: unknown) => {
        const waiters = [...running!.waiters, ...(waiting?.waiters ?? [])]
        running = null
        waiting = null
        wanted = null
        hooks.failed(error)
        hooks.changed()
        for (const waiter of waiters) waiter(false)
      },
    )
  }

  return {
    shown: server => wanted ?? confirmed ?? server,
    want(target, again = false) {
      wanted = target
      hooks.changed()
      return new Promise<boolean>((resolve) => {
        if (running) waiting = { target, again: again || (waiting?.again ?? false), waiters: [...(waiting?.waiters ?? []), resolve] }
        else start(target, [resolve])
      })
    },
    refreshed() {
      if (running || waiting) return
      confirmed = null
      hooks.changed()
    },
    get syncing() {
      return running !== null || waiting !== null
    },
  }
}

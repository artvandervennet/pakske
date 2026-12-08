// One request at a time, and only the last waiting value goes out after it, so the server never gets two values that could arrive the wrong way round.
export interface Sync<T> {
  shown: (server: T) => T
  readonly held: { value: T } | null
  want: (target: T, again?: boolean) => Promise<boolean>
  refreshed: (at?: number) => void
  readonly syncing: boolean
}

let clock = 0
export function syncStamp(): number {
  return ++clock
}

type Waiter = (saved: boolean) => void

export function createSync<T>(
  send: (target: T) => Promise<unknown>,
  hooks: {
    changed: () => void
    saved: (target: T) => void
    failed: (error: unknown) => void
  },
  options: {
    refusalDropsWaiting?: boolean
    same?: (a: T, b: T) => boolean
    took?: (target: T, answer: unknown) => T
  } = {},
): Sync<T> {
  const same = options.same ?? Object.is
  let wanted: { value: T } | null = null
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

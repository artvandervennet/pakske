/** How long a removal can be undone. */
export const UNDO_MS = 10_000

/** What a held removal fails with when it is undone: nothing went wrong, so it has no words. */
export const UNDONE = { data: { code: 'undone' } }

export interface HeldRemovals {
  hold: <T>(message: string, request: () => Promise<T>) => Promise<T>
  undo: () => void
  commit: () => Promise<void>
}

/**
 * Keeps the request of a removal back until `commit`, so undoing it is not sending it. One at a
 * time: the next removal sends the one before it. The toast that offers the undo keeps the time.
 */
export function createHeldRemovals(changed: (message: string | null) => void): HeldRemovals {
  let held: { send: () => void, drop: () => void } | null = null
  let sent: Promise<void> = Promise.resolve()

  function take() {
    const was = held
    held = null
    if (was) changed(null)
    return was
  }

  // The request starts inside this call, not a moment later: a page that is closing sends
  // nothing any more after it, and a save of the order made next must come behind it.
  function commit(): Promise<void> {
    take()?.send()
    return sent
  }

  return {
    hold<T>(message: string, request: () => Promise<T>) {
      void commit()
      return new Promise<T>((resolve, reject) => {
        held = {
          send() {
            const answer = request()
            const before = sent
            sent = Promise.allSettled([before, answer]).then(() => {})
            answer.then(resolve, reject)
          },
          drop: () => reject(UNDONE),
        }
        changed(message)
      })
    },
    undo: () => take()?.drop(),
    commit,
  }
}

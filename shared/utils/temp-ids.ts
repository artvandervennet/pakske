/**
 * The ids of rows that show at the press, before the server gave them one: a wish, a group, a
 * note or a message someone adds. A number below zero where the server's ids are numbers, a
 * string that starts with `tmp-` where they are strings. They stay in the page: nothing is sent
 * with one, a request that needs the row's id waits for the real one (`real`).
 *
 * Once the server answers, the row shows with its real id. The page keeps drawing it as the
 * same row (`keyOf`), so nothing is made again: the focus and the place on the page stay, and
 * nothing that comes in moves again.
 *
 * No Vue in here, so the tests can drive it.
 */
export type RowId = number | string

/** Whether the id is one the page made, not the server. */
export function isTemp(id: RowId): boolean {
  return typeof id === 'number' ? id < 0 : id.startsWith('tmp-')
}

/**
 * Ids chosen while some rows were still waiting for theirs, as those rows are now (`current` of
 * TempIds): the real id where the server gave one, and without the rows it refused.
 */
export function currentIds<T extends RowId>(ids: T[], current: (id: T) => T | null): T[] {
  return ids.map(current).filter((id): id is T => id !== null)
}

export interface TempIds {
  /** A new local id for a row whose real id is a number. */
  number: () => number
  /** A new local id for a row whose real id is a string. */
  text: () => string
  /** The server gave the row `id` the real id `to`, or refused it (null). */
  settle: (id: RowId, to: RowId | null) => void
  /** The real id, once the server gave it; null when it refused the row. Any other id is itself. */
  real: <T extends RowId>(id: T) => Promise<T | null>
  /** The real id if there is one already, null for a refused row, else the id itself. */
  current: <T extends RowId>(id: T) => T | null
  /** What the page draws the row by: the local id it had first, also after it got its real one. */
  keyOf: (id: RowId) => RowId
  /** Runs `then` each time a row gets its real id or is refused. */
  onSettle: (then: (from: RowId, to: RowId | null) => void) => void
}

export function createTempIds(): TempIds {
  let last = 0
  const settled = new Map<RowId, RowId | null>()
  const firstKey = new Map<RowId, string>()
  const waiting = new Map<RowId, ((to: RowId | null) => void)[]>()
  const listeners: ((from: RowId, to: RowId | null) => void)[] = []
  const keyFor = (id: RowId) => (typeof id === 'number' ? `tmp${id}` : id)

  return {
    number: () => -++last,
    text: () => `tmp-${++last}`,
    settle(id, to) {
      if (settled.has(id)) return
      settled.set(id, to)
      if (to !== null) firstKey.set(to, keyFor(id))
      for (const resolve of waiting.get(id) ?? []) resolve(to)
      waiting.delete(id)
      for (const then of listeners) then(id, to)
    },
    real<T extends RowId>(id: T): Promise<T | null> {
      if (!isTemp(id)) return Promise.resolve(id)
      if (settled.has(id)) return Promise.resolve(settled.get(id) as T | null)
      return new Promise((resolve) => {
        waiting.set(id, [...(waiting.get(id) ?? []), to => resolve(to as T | null)])
      })
    },
    current<T extends RowId>(id: T): T | null {
      return settled.has(id) ? settled.get(id) as T | null : id
    },
    keyOf: id => firstKey.get(id) ?? (isTemp(id) ? keyFor(id) : id),
    onSettle(then) {
      listeners.push(then)
    },
  }
}

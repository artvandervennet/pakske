export type RowId = number | string

export function isTemp(id: RowId): boolean {
  return typeof id === 'number' ? id < 0 : id.startsWith('tmp-')
}

export function currentIds<T extends RowId>(ids: T[], current: (id: T) => T | null): T[] {
  return ids.map(current).filter((id): id is T => id !== null)
}

export interface TempIds {
  number: () => number
  text: () => string
  settle: (id: RowId, to: RowId | null) => void
  real: <T extends RowId>(id: T) => Promise<T | null>
  current: <T extends RowId>(id: T) => T | null
  keyOf: (id: RowId) => RowId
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

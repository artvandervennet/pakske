import { createSync, type Sync } from './sync'

export interface Changes {
  change: <T>(key: string, value: T, send: (value: T) => Promise<unknown>, same?: (a: T, b: T) => boolean) => Promise<unknown>
  shown: <T>(key: string, server: T) => T
  gone: (key: string) => boolean
  refreshed: (at?: number) => void
  readonly syncing: boolean
  settled: () => Promise<void>
}

interface Entry {
  sync: Sync<unknown>
  send: (value: unknown) => Promise<unknown>
  error: unknown
}

export function createChanges(hooks: {
  changed: () => void
  settled: () => void
  failed: (error: unknown) => void
}): Changes {
  const entries = new Map<string, Entry>()
  const running = new Set<Promise<unknown>>()
  const syncing = () => [...entries.values()].some(entry => entry.sync.syncing)

  function entryFor(key: string, same?: (a: never, b: never) => boolean): Entry {
    const found = entries.get(key)
    if (found) return found
    const entry: Entry = {
      send: () => Promise.resolve(),
      error: null,
      sync: createSync<unknown>(value => entry.send(value), {
        changed: hooks.changed,
        saved: () => {
          if (!syncing()) hooks.settled()
        },
        failed: (error) => {
          entry.error = error
          hooks.failed(error)
        },
      }, { same: same as ((a: unknown, b: unknown) => boolean) | undefined }),
    }
    entries.set(key, entry)
    return entry
  }

  return {
    change(key, value, send, same) {
      const entry = entryFor(key, same as (a: never, b: never) => boolean)
      entry.send = send as (value: unknown) => Promise<unknown>
      const done = entry.sync.want(value).then(saved => (saved ? null : entry.error ?? new Error('not saved')))
      running.add(done)
      void done.finally(() => running.delete(done))
      return done
    },
    shown<T>(key: string, server: T): T {
      const entry = entries.get(key)
      return entry ? entry.sync.shown(server) as T : server
    },
    gone(key) {
      return entries.get(key)?.sync.shown(false) === true
    },
    refreshed(at) {
      for (const entry of entries.values()) entry.sync.refreshed(at)
    },
    get syncing() {
      return syncing()
    },
    async settled() {
      while (running.size) await Promise.allSettled([...running])
    },
  }
}

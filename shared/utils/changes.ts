import { createSync, type Sync } from './sync'

/**
 * The changes a page shows at the press while the server hears of them behind it: a row that
 * goes (a request declined, a friend removed, a notice wiped, a list forgotten), or a value that
 * changes (a name, the lists a friend finds). One createSync (sync.ts) per thing, by a key the
 * page chooses, such as `request:<id>`; a removal is the value `true`.
 *
 * Each thing has its own line of requests, so several rows that go at once are answered one by
 * one, and a refusal brings back only the row it was about. A second press on a thing whose
 * request is on its way doesn't send it again: it is answered with that request.
 *
 * No Vue in here: `changed` says when what shows may be different, so a composable can follow it
 * (useChanges.ts), and the tests can drive it with requests of their own.
 */
export interface Changes {
  /**
   * Shows `value` for the thing `key` names, and sends it with `send`. Answers null once the
   * server took it, else what went wrong, for the words the page says where it always did.
   */
  change: <T>(key: string, value: T, send: (value: T) => Promise<unknown>, same?: (a: T, b: T) => boolean) => Promise<unknown>
  /** What to show for `key`, given what the page's data has. */
  shown: <T>(key: string, server: T) => T
  /** Whether the row `key` names is going or gone, and the page's data doesn't know yet. */
  gone: (key: string) => boolean
  /** The page's data came in, asked for at `at` (syncStamp). */
  refreshed: (at?: number) => void
  /** Whether anything is on its way. */
  readonly syncing: boolean
  /** Resolves once nothing is on its way. */
  settled: () => Promise<void>
}

interface Entry {
  sync: Sync<unknown>
  // Set again by every change, so the request that goes out is the latest one's.
  send: (value: unknown) => Promise<unknown>
  error: unknown
}

export function createChanges(hooks: {
  changed: () => void
  /** A change was saved and nothing else is on its way: the page's data can be fetched again. */
  settled: () => void
  /** A change was refused or failed; it shows as the page's data has it again. */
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

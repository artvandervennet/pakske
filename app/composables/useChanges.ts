import type { InjectionKey } from 'vue'
import { createChanges } from '#shared/utils/changes'

/**
 * What a page shows at the press, for a page with data of its own (friends, notices, lists,
 * settings, a Secret Santa group): createChanges (shared/utils/changes.ts), followed by Vue.
 * `refresh` fetches the page's data again. It runs once nothing is on its way any more, and
 * after a refusal the server gave; a request that never reached the server (offline) doesn't
 * fetch, so the page keeps what it had, with the row back and the reason beside it.
 *
 * Every other fetch of the same data that should count goes through `reload`, so a list asked
 * for before the server took a change doesn't bring a removed row back for a moment.
 */
export function useChanges(refresh: () => Promise<unknown>) {
  const version = ref(0)

  // `refresh` may answer false: it got no data (it failed, or a newer answer came first). That
  // is no list that came in.
  async function reload() {
    const at = syncStamp()
    if ((await refresh()) !== false) changes.refreshed(at)
  }

  // Several refusals that come together (a bulk action, one request shared by several rows) ask
  // for the data once.
  let reloadAsked = false
  function reloadSoon() {
    if (reloadAsked) return
    reloadAsked = true
    setTimeout(() => {
      reloadAsked = false
      void reload()
    }, 0)
  }

  const changes = createChanges({
    changed: () => version.value++,
    settled: reloadSoon,
    failed: (error) => {
      // The thing may have changed or gone meanwhile, somewhere else; a request that got no
      // answer says nothing about that.
      if ((error as { statusCode?: number } | null)?.statusCode !== undefined) reloadSoon()
    },
  })

  return {
    change: changes.change,
    /** What to show for `key`, given what the page's data has. */
    shown<T>(key: string, server: T): T {
      void version.value
      return changes.shown(key, server)
    },
    /** Whether the row `key` names is going or gone. */
    gone(key: string): boolean {
      void version.value
      return changes.gone(key)
    },
    reload,
    settled: changes.settled,
  }
}

export type PageChanges = ReturnType<typeof useChanges>

const key: InjectionKey<PageChanges> = Symbol('page-changes')

/** For a page whose rows change its data through it (the friends page and its rows). */
export function providePageChanges(changes: PageChanges) {
  provide(key, changes)
}

/** The page's changes, for a row on it. */
export function injectPageChanges(): PageChanges {
  const changes = inject(key, null)
  if (!changes) throw new Error('A page’s changes are only there on that page.')
  return changes
}

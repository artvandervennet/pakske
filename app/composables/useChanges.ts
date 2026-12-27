import type { InjectionKey } from 'vue'
import { createChanges } from '#shared/utils/changes'

export function useChanges(refresh: () => Promise<unknown>) {
  const version = ref(0)
  const undo = useUndo()

  async function reload() {
    const at = syncStamp()
    if ((await refresh()) !== false) changes.refreshed(at)
  }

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
      // What was saved meanwhile waited with its reload for the removal that is now undone.
      if (error === UNDONE || (error as { statusCode?: number } | null)?.statusCode !== undefined) reloadSoon()
    },
  })

  return {
    change: changes.change,
    shown<T>(key: string, server: T): T {
      void version.value
      return changes.shown(key, server)
    },
    gone(key: string): boolean {
      void version.value
      return changes.gone(key)
    },
    reload,
    settled() {
      void undo.commit()
      return changes.settled()
    },
  }
}

export type PageChanges = ReturnType<typeof useChanges>

const key: InjectionKey<PageChanges> = Symbol('page-changes')

export function providePageChanges(changes: PageChanges) {
  provide(key, changes)
}

export function injectPageChanges(): PageChanges {
  const changes = inject(key, null)
  if (!changes) throw new Error('A page’s changes are only there on that page.')
  return changes
}

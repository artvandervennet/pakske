import { createSync } from './sync'

export interface TickSync {
  shown: (server: number) => number
  want: (target: number, again?: boolean) => Promise<boolean>
  refreshed: (at?: number) => void
  readonly syncing: boolean
}

export function createTickSync(
  send: (target: number) => Promise<unknown>,
  hooks: {
    changed: () => void
    saved: (target: number) => void
    failed: (error: unknown) => void
  },
): TickSync {
  const sync = createSync(send, hooks, { refusalDropsWaiting: true })
  return {
    shown: sync.shown,
    want: sync.want,
    refreshed: at => sync.refreshed(at),
    get syncing() {
      return sync.syncing
    },
  }
}

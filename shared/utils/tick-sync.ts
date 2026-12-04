import { createSync } from './sync'

/**
 * How a tick reaches the server while the page already shows it (useWishTick.ts): the queue of
 * every change that shows at once (createSync in sync.ts), for one wish's number.
 *
 * A press shows its number at once and the request goes out behind it. One request per wish is
 * on its way at a time: presses made meanwhile are kept, and only the last of them goes out when
 * the running request ends, so the server never gets two numbers at once that could arrive the
 * wrong way round. A refused or failed request takes the number back to what the server took
 * last, and drops what was waiting behind it. While anything is on its way, a list that comes in
 * shows the person's own number as they asked for it, not the older one the server had; once
 * nothing is, the list is the truth again.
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
  /**
   * The list came in with new numbers: once nothing is on its way, they count again, if it was
   * asked for after the server took the last number (`at`, from syncStamp).
   */
  refreshed: (at?: number) => void
  /** Whether a request is on its way or waiting. */
  readonly syncing: boolean
}

export function createTickSync(
  send: (target: number) => Promise<unknown>,
  hooks: {
    changed: () => void
    /** After each saved request; `syncing` is already false when it was the last one. */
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

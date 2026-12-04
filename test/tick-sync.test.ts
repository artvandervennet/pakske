import { describe, expect, it } from 'vitest'
import { syncStamp } from '../shared/utils/sync'
import { createTickSync } from '../shared/utils/tick-sync'

// A server that answers when the test says so, and remembers what it was sent.
function fakeServer() {
  const sent: number[] = []
  const answers: { resolve: () => void, reject: (error: unknown) => void }[] = []
  const send = (target: number) => {
    sent.push(target)
    return new Promise<void>((resolve, reject) => answers.push({ resolve, reject }))
  }
  const settle = () => new Promise(resolve => setTimeout(resolve, 0))
  return {
    sent,
    send,
    async answer() {
      answers.shift()!.resolve()
      await settle()
    },
    async refuse(error: unknown) {
      answers.shift()!.reject(error)
      await settle()
    },
    settle,
  }
}

function setup() {
  const server = fakeServer()
  const failures: unknown[] = []
  const saves: number[] = []
  let changes = 0
  const sync = createTickSync(server.send, {
    changed: () => changes++,
    saved: target => saves.push(target),
    failed: error => failures.push(error),
  })
  return { server, sync, failures, saves, changes: () => changes }
}

describe('a tick that shows before the server has it', () => {
  it('shows the new number at the press, before any answer', async () => {
    const { server, sync, changes } = setup()
    sync.want(1)
    expect(sync.shown(0)).toBe(1)
    expect(changes()).toBe(1)
    expect(sync.syncing).toBe(true)
    await server.settle()
    expect(server.sent).toEqual([1])
  })

  it('sends one request at a time, then only the last number asked for meanwhile', async () => {
    const { server, sync } = setup()
    const first = sync.want(1)
    await server.settle()
    const second = sync.want(2)
    const third = sync.want(3)
    expect(sync.shown(0)).toBe(3)
    expect(server.sent).toEqual([1])
    await server.answer()
    expect(server.sent).toEqual([1, 3])
    expect(sync.shown(0)).toBe(3)
    await server.answer()
    expect(server.sent).toEqual([1, 3])
    expect(await Promise.all([first, second, third])).toEqual([true, true, true])
    expect(sync.syncing).toBe(false)
  })

  it('sends nothing more when the presses meanwhile came back to the number on its way', async () => {
    const { server, sync } = setup()
    sync.want(1)
    await server.settle()
    sync.want(0)
    sync.want(1)
    await server.answer()
    expect(server.sent).toEqual([1])
    expect(sync.syncing).toBe(false)
    expect(sync.shown(0)).toBe(1)
  })

  it('sends the same number again when a choice goes along with it', async () => {
    const { server, sync } = setup()
    sync.want(2)
    await server.settle()
    sync.want(2, true)
    await server.answer()
    expect(server.sent).toEqual([2, 2])
  })

  it('goes back to what the server had when it refuses, and passes the refusal on', async () => {
    const { server, sync, failures, saves } = setup()
    const refusal = { data: { code: 'quantity_exceeded' } }
    const press = sync.want(1)
    await server.settle()
    const later = sync.want(2)
    await server.refuse(refusal)
    expect(sync.shown(0)).toBe(0)
    expect(failures).toEqual([refusal])
    expect(saves).toEqual([])
    expect(await press).toBe(false)
    // What was waiting behind the refused request goes with it, unsent.
    expect(await later).toBe(false)
    expect(server.sent).toEqual([1])
    expect(sync.syncing).toBe(false)
  })

  it('goes back to the number the server took last, not the older one the list still has', async () => {
    const { server, sync } = setup()
    sync.want(1)
    await server.settle()
    sync.want(2)
    await server.answer()
    await server.refuse(new Error('offline'))
    expect(sync.shown(0)).toBe(1)
  })

  it('keeps the number asked for when an older list comes in while a request is on its way', async () => {
    const { server, sync } = setup()
    sync.want(2)
    await server.settle()
    sync.refreshed()
    expect(sync.shown(1)).toBe(2)
    await server.answer()
    // Saved, and the list that follows hasn't come yet: still what the server took.
    expect(sync.shown(1)).toBe(2)
  })

  it('shows the list once nothing is on its way, also when it has another number', async () => {
    const { server, sync } = setup()
    sync.want(2)
    await server.settle()
    await server.answer()
    sync.refreshed()
    expect(sync.shown(1)).toBe(1)
  })

  it('tells after each saved request, and is no longer syncing after the last', async () => {
    const { server, sync, saves } = setup()
    const syncingWhenSaved: boolean[] = []
    sync.want(1)
    await server.settle()
    sync.want(2)
    await server.answer()
    syncingWhenSaved.push(sync.syncing)
    await server.answer()
    syncingWhenSaved.push(sync.syncing)
    expect(saves).toEqual([1, 2])
    expect(syncingWhenSaved).toEqual([true, false])
  })

  it('keeps a saved number over a list that was asked for before the server took it', async () => {
    const { server, sync } = setup()
    sync.want(1)
    const asked = syncStamp()
    await server.settle()
    await server.answer()
    // A list asked for before the tick was saved still has the old number: it doesn't count.
    sync.refreshed(asked)
    expect(sync.shown(0)).toBe(1)
    // One asked for after it does.
    sync.refreshed(syncStamp())
    expect(sync.shown(0)).toBe(0)
  })

  it('fails like a refusal when the request throws before it is sent', async () => {
    const failures: unknown[] = []
    const sync = createTickSync(() => {
      throw new Error('no network')
    }, { changed: () => {}, saved: () => {}, failed: error => failures.push(error) })
    expect(await sync.want(1)).toBe(false)
    expect(sync.shown(0)).toBe(0)
    expect(failures).toHaveLength(1)
  })
})

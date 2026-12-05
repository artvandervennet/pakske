import { describe, expect, it } from 'vitest'
import { createRemovals } from '../shared/utils/removals'

function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>(done => (resolve = done))
  return { promise, resolve }
}

const tick = () => new Promise(resolve => setTimeout(resolve, 0))

describe('deletes that a message written later waits for', () => {
  it('holds a message back until a delete pressed before it was written is done, also of a message still being sent', async () => {
    const removals = createRemovals()
    const log: string[] = []
    const firstPosted = deferred()

    // Message 1 is written: nothing was being deleted.
    const firstWaits = removals.before()
    const firstPost = (async () => {
      await firstWaits()
      log.push('post 1')
      await firstPosted.promise
    })()

    // Message 1 is deleted while it is still being sent: the delete waits for its id.
    const deleted = deferred()
    void removals.add((async () => {
      await firstPost
      log.push('delete 1')
      await deleted.promise
    })())

    // Message 2 is written after that.
    const secondWaits = removals.before()
    const secondPost = (async () => {
      await secondWaits()
      log.push('post 2')
    })()

    await tick()
    expect(log).toEqual(['post 1'])
    firstPosted.resolve()
    await tick()
    expect(log).toEqual(['post 1', 'delete 1'])
    deleted.resolve()
    await secondPost
    expect(log).toEqual(['post 1', 'delete 1', 'post 2'])
  })

  it('doesn’t hold a message back for a delete pressed after it was written', async () => {
    const removals = createRemovals()
    const waits = removals.before()
    void removals.add(new Promise(() => {}))
    await expect(waits()).resolves.toBeUndefined()
  })

  it('lets a message go after a delete that was refused', async () => {
    const removals = createRemovals()
    void removals.add(Promise.reject(new Error('refused'))).catch(() => {})
    await expect(removals.before()()).resolves.toBeUndefined()
  })
})

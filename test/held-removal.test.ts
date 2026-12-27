import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createChanges } from '../shared/utils/changes'
import { createHeldRemovals, UNDONE } from '../shared/utils/held-removal'

function setup() {
  const said: (string | null)[] = []
  const sent: string[] = []
  const held = createHeldRemovals(message => said.push(message))
  const request = (name: string) => async () => {
    sent.push(name)
    return name
  }
  return { said, sent, held, request }
}

describe('a removal that can still be undone', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('sends its request only at the commit', async () => {
    const { said, sent, held, request } = setup()
    const done = held.hold('gone', request('a'))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(sent).toEqual([])
    void held.commit()
    await expect(done).resolves.toBe('a')
    expect(said).toEqual(['gone', null])
  })

  it('never sends it once undone', async () => {
    const { sent, held, request } = setup()
    const done = held.hold('gone', request('a'))
    held.undo()
    await expect(done).rejects.toBe(UNDONE)
    void held.commit()
    expect(sent).toEqual([])
  })

  it('sends the one before when another follows, and undoes only the last', async () => {
    const { said, sent, held, request } = setup()
    const first = held.hold('one', request('a'))
    const second = held.hold('two', request('b'))
    expect(sent).toEqual(['a'])
    held.undo()
    await expect(first).resolves.toBe('a')
    await expect(second).rejects.toBe(UNDONE)
    expect(said).toEqual(['one', null, 'two', null])
  })

  it('starts the request inside commit, and commit waits for its answer, also a refusal', async () => {
    const { held } = setup()
    let refuse!: (error: unknown) => void
    let started = false
    const done = held.hold('gone', () => {
      started = true
      return new Promise((_, reject) => (refuse = reject))
    })
    let over = false
    const committed = held.commit().then(() => (over = true))
    expect(started).toBe(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(over).toBe(false)
    refuse('no')
    await expect(done).rejects.toBe('no')
    await committed
  })

  it('brings the row back when undone, and can remove it again', async () => {
    const { sent, held, request } = setup()
    const changes = createChanges({ changed: () => {}, settled: () => {}, failed: () => {} })
    const remove = () => changes.change('row', true, () => held.hold('gone', request('a')))
    const first = remove()
    await vi.advanceTimersByTimeAsync(0)
    expect(changes.gone('row')).toBe(true)
    held.undo()
    expect(await first).toBe(UNDONE)
    expect(changes.gone('row')).toBe(false)
    const again = remove()
    await vi.advanceTimersByTimeAsync(0)
    void held.commit()
    expect(await again).toBeNull()
    expect(sent).toEqual(['a'])
    expect(changes.gone('row')).toBe(true)
  })
})

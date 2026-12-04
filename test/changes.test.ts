import { describe, expect, it } from 'vitest'
import { createChanges } from '../shared/utils/changes'
import { syncStamp } from '../shared/utils/sync'

const settle = () => new Promise(resolve => setTimeout(resolve, 0))

// Requests that answer when the test says so, by the key they were sent for.
function fakeServer() {
  const answers = new Map<string, { resolve: () => void, reject: (error: unknown) => void }[]>()
  const sent: [string, unknown][] = []
  const send = (key: string) => (value: unknown) => {
    sent.push([key, value])
    return new Promise<void>((resolve, reject) => answers.set(key, [...(answers.get(key) ?? []), { resolve, reject }]))
  }
  const next = (key: string) => {
    const queue = answers.get(key)!
    return queue.shift()!
  }
  return {
    sent,
    send,
    async answer(key: string) {
      next(key).resolve()
      await settle()
    },
    async refuse(key: string, error: unknown) {
      next(key).reject(error)
      await settle()
    },
  }
}

function setup() {
  const server = fakeServer()
  const log: string[] = []
  const changes = createChanges({
    changed: () => log.push('changed'),
    settled: () => log.push('settled'),
    failed: () => log.push('failed'),
  })
  return { server, changes, log }
}

describe('changes on a page that show before the server has them', () => {
  it('hides a removed row at the press, and keeps it hidden once the server took it', async () => {
    const { server, changes } = setup()
    const done = changes.change('request:a', true, server.send('request:a'))
    expect(changes.gone('request:a')).toBe(true)
    expect(changes.gone('request:b')).toBe(false)
    await settle()
    await server.answer('request:a')
    expect(await done).toBeNull()
    // No list came since: the row stays away.
    expect(changes.gone('request:a')).toBe(true)
    changes.refreshed(syncStamp())
    expect(changes.gone('request:a')).toBe(false)
  })

  it('brings a refused row back and answers with what went wrong', async () => {
    const { server, changes, log } = setup()
    const done = changes.change('friend:7', true, server.send('friend:7'))
    await settle()
    const refusal = new Error('not_found')
    await server.refuse('friend:7', refusal)
    expect(await done).toBe(refusal)
    expect(changes.gone('friend:7')).toBe(false)
    expect(log).toContain('failed')
  })

  it('brings back exactly the rows that were refused when several go at once', async () => {
    const { server, changes } = setup()
    const keys = ['list:a', 'list:b', 'list:c']
    const done = keys.map(key => changes.change(key, true, server.send(key)))
    expect(keys.map(changes.gone)).toEqual([true, true, true])
    await settle()
    await server.answer('list:a')
    await server.refuse('list:b', new Error('no'))
    await server.answer('list:c')
    const failures = await Promise.all(done)
    expect(failures.map(failure => failure === null)).toEqual([true, false, true])
    expect(keys.map(changes.gone)).toEqual([true, false, true])
  })

  it('shows a value, as for a name, and goes back to the list’s on a refusal', async () => {
    const { server, changes } = setup()
    void changes.change('title', 'Kerst 2026', server.send('title'))
    expect(changes.shown('title', 'Kerst')).toBe('Kerst 2026')
    await settle()
    await server.refuse('title', new Error('empty'))
    expect(changes.shown('title', 'Kerst')).toBe('Kerst')
  })

  it('says it settled only once nothing more is on its way', async () => {
    const { server, changes, log } = setup()
    void changes.change('a', true, server.send('a'))
    void changes.change('b', true, server.send('b'))
    await settle()
    await server.answer('a')
    expect(log).not.toContain('settled')
    expect(changes.syncing).toBe(true)
    await server.answer('b')
    expect(log).toContain('settled')
    expect(changes.syncing).toBe(false)
  })

  it('keeps a removal over a list that was asked for before the server took it', async () => {
    const { server, changes } = setup()
    void changes.change('notice:1', true, server.send('notice:1'))
    const asked = syncStamp()
    await settle()
    await server.answer('notice:1')
    changes.refreshed(asked)
    expect(changes.gone('notice:1')).toBe(true)
    changes.refreshed(syncStamp())
    expect(changes.gone('notice:1')).toBe(false)
  })

  it('sends a second press on the same row once, and answers both with its answer', async () => {
    const { server, changes } = setup()
    const first = changes.change('message:x', true, server.send('message:x'))
    await settle()
    const second = changes.change('message:x', true, server.send('message:x'))
    await server.answer('message:x')
    expect(await first).toBeNull()
    expect(await second).toBeNull()
    expect(server.sent).toEqual([['message:x', true]])
  })

  it('sends the latest set when a switch is flipped again before the first answer', async () => {
    const { server, changes } = setup()
    const same = (a: string[], b: string[]) => a.join() === b.join()
    void changes.change('friend:7:lists', ['a'], server.send('lists'), same)
    await settle()
    void changes.change('friend:7:lists', ['a', 'b'], server.send('lists'), same)
    // The first is refused: the later flip still goes, and is what shows meanwhile.
    await server.refuse('lists', new Error('offline'))
    expect(changes.shown('friend:7:lists', [] as string[])).toEqual(['a', 'b'])
    await server.answer('lists')
    expect(server.sent).toEqual([['lists', ['a']], ['lists', ['a', 'b']]])
    expect(changes.shown('friend:7:lists', [] as string[])).toEqual(['a', 'b'])
  })

  it('resolves `settled` once nothing is on its way', async () => {
    const { server, changes } = setup()
    void changes.change('a', true, server.send('a'))
    let done = false
    void changes.settled().then(() => (done = true))
    await settle()
    expect(done).toBe(false)
    await server.answer('a')
    await settle()
    expect(done).toBe(true)
  })
})

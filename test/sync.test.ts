import { describe, expect, it } from 'vitest'
import { createSync, syncStamp } from '../shared/utils/sync'

// A server that answers when the test says so, and remembers what it was sent.
function fakeServer<T>() {
  const sent: T[] = []
  const answers: { resolve: () => void, reject: (error: unknown) => void }[] = []
  const send = (target: T) => {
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

function setup<T>(options: { refusalDropsWaiting?: boolean } = {}) {
  const server = fakeServer<T>()
  const failures: unknown[] = []
  const saves: T[] = []
  const sync = createSync<T>(server.send, {
    changed: () => {},
    saved: target => saves.push(target),
    failed: error => failures.push(error),
  }, options)
  return { server, sync, failures, saves }
}

describe('a change that shows before the server has it', () => {
  it('shows a text at the press, and holds nothing once the list has it', async () => {
    const { server, sync } = setup<string>()
    expect(sync.held).toBeNull()
    sync.want('Lego')
    expect(sync.shown('Sokken')).toBe('Lego')
    expect(sync.held).toEqual({ value: 'Lego' })
    await server.settle()
    await server.answer()
    // Saved, and no list has come since: still the text the server took.
    expect(sync.shown('Sokken')).toBe('Lego')
    sync.refreshed()
    expect(sync.held).toBeNull()
    expect(sync.shown('Lego')).toBe('Lego')
  })

  it('shows and sends null as a value of its own, as for a note that was emptied', async () => {
    const { server, sync } = setup<string | null>()
    sync.want(null)
    expect(sync.shown('Graag in het blauw')).toBeNull()
    expect(sync.held).toEqual({ value: null })
    await server.settle()
    expect(server.sent).toEqual([null])
    await server.refuse(new Error('offline'))
    expect(sync.shown('Graag in het blauw')).toBe('Graag in het blauw')
  })

  it('takes a removal like any value, and puts the thing back when it is refused', async () => {
    const { server, sync, failures } = setup<boolean>()
    const done = sync.want(true)
    expect(sync.shown(false)).toBe(true)
    await server.settle()
    await server.refuse({ data: { code: 'forbidden' } })
    expect(sync.shown(false)).toBe(false)
    expect(failures).toEqual([{ data: { code: 'forbidden' } }])
    expect(await done).toBe(false)
  })

  it('sends one request at a time, then only the last value asked for meanwhile', async () => {
    const { server, sync } = setup<string>()
    const first = sync.want('a')
    await server.settle()
    const second = sync.want('ab')
    const third = sync.want('abc')
    expect(server.sent).toEqual(['a'])
    await server.answer()
    expect(server.sent).toEqual(['a', 'abc'])
    await server.answer()
    expect(await Promise.all([first, second, third])).toEqual([true, true, true])
    expect(sync.syncing).toBe(false)
  })

  it('sends the later value when an earlier one is refused, and judges both by that one', async () => {
    const { server, sync, failures, saves } = setup<string>()
    const empty = sync.want('')
    await server.settle()
    const named = sync.want('Lego')
    await server.refuse({ data: { code: 'invalid_input' } })
    // The refusal of the empty title doesn't show: the title typed after it is on its way.
    expect(failures).toEqual([])
    expect(sync.shown('Sokken')).toBe('Lego')
    expect(server.sent).toEqual(['', 'Lego'])
    await server.answer()
    expect(await Promise.all([empty, named])).toEqual([true, true])
    expect(saves).toEqual(['Lego'])
    expect(sync.shown('Sokken')).toBe('Lego')
  })

  it('goes back to what the server took last when the later value is refused too', async () => {
    const { server, sync, failures } = setup<string>()
    sync.want('Lego')
    await server.settle()
    await server.answer()
    const first = sync.want('')
    await server.settle()
    const second = sync.want(' ')
    await server.refuse('first')
    await server.refuse('second')
    expect(sync.shown('Sokken')).toBe('Lego')
    expect(failures).toEqual(['second'])
    expect(await Promise.all([first, second])).toEqual([false, false])
  })

  it('sends nothing more when the changes meanwhile came back to the list on its way', async () => {
    const server = fakeServer<string[]>()
    const sync = createSync<string[]>(server.send, { changed: () => {}, saved: () => {}, failed: () => {} }, {
      same: (a, b) => a.join('\n') === b.join('\n'),
    })
    sync.want(['https://a.be'])
    await server.settle()
    sync.want([])
    sync.want(['https://a.be'])
    await server.answer()
    expect(server.sent).toEqual([['https://a.be']])
    expect(sync.syncing).toBe(false)
  })

  it('drops what waits behind a refused request when asked to, as a tick does', async () => {
    const { server, sync, failures } = setup<number>({ refusalDropsWaiting: true })
    const first = sync.want(1)
    await server.settle()
    const later = sync.want(2)
    await server.refuse('no')
    expect(server.sent).toEqual([1])
    expect(failures).toEqual(['no'])
    expect(await Promise.all([first, later])).toEqual([false, false])
  })

  it('keeps the value asked for when an older list comes in while a request is on its way', async () => {
    const { server, sync } = setup<string>()
    sync.want('Lego')
    await server.settle()
    sync.refreshed(syncStamp())
    expect(sync.shown('Sokken')).toBe('Lego')
  })

  it('keeps what the server took over a list that was asked for before the server answered', async () => {
    const { server, sync } = setup<string>()
    sync.want('Lego')
    await server.settle()
    // A refresh that started while the request was on its way, and arrives after its answer.
    const started = syncStamp()
    await server.answer()
    sync.refreshed(started)
    expect(sync.shown('Sokken')).toBe('Lego')
    // A list asked for after the answer is the truth again.
    sync.refreshed(syncStamp())
    expect(sync.held).toBeNull()
    expect(sync.shown('Sokken')).toBe('Sokken')
  })

  it('sends a value again when asked to, also when the server has it', async () => {
    const { server, sync } = setup<number>()
    sync.want(1)
    await server.settle()
    await server.answer()
    // A choice that goes along with the value, such as giving without a name.
    const again = sync.want(1, true)
    await server.settle()
    expect(server.sent).toEqual([1, 1])
    await server.answer()
    expect(await again).toBe(true)
  })

  it('sends again what waits with `again`, even when it is the value on its way', async () => {
    const { server, sync } = setup<number>()
    sync.want(2)
    await server.settle()
    sync.want(2, true)
    await server.answer()
    expect(server.sent).toEqual([2, 2])
  })

  it('takes two arrays with the same links as the same value', async () => {
    const server = fakeServer<string[]>()
    const sync = createSync<string[]>(server.send, { changed: () => {}, saved: () => {}, failed: () => {} }, {
      same: (a, b) => a.length === b.length && a.every((url, at) => url === b[at]),
    })
    const first = sync.want(['https://a.be', 'https://b.be'])
    await server.settle()
    // A copy of the array on its way: nothing more to send.
    const second = sync.want(['https://a.be', 'https://b.be'])
    await server.answer()
    expect(server.sent).toEqual([['https://a.be', 'https://b.be']])
    expect(await Promise.all([first, second])).toEqual([true, true])
  })

  it('keeps the value that waits when a list comes in, as long as anything is on its way', async () => {
    const { server, sync } = setup<string>()
    sync.want('Lego')
    await server.settle()
    sync.want('Duplo')
    sync.refreshed(syncStamp())
    expect(sync.shown('Sokken')).toBe('Duplo')
    await server.answer()
    sync.refreshed(syncStamp())
    expect(sync.shown('Sokken')).toBe('Duplo')
  })

  it('keeps what the server took first when a later value is refused, until a newer list', async () => {
    const { server, sync } = setup<string>()
    sync.want('Lego')
    await server.settle()
    await server.answer()
    sync.want('Duplo')
    await server.settle()
    await server.refuse('no')
    expect(sync.shown('Sokken')).toBe('Lego')
    sync.refreshed(syncStamp())
    expect(sync.shown('Sokken')).toBe('Sokken')
  })

  it('fails like a refusal when the request throws before it is sent', async () => {
    const failures: unknown[] = []
    const sync = createSync<string>(() => {
      throw new Error('no network')
    }, { changed: () => {}, saved: () => {}, failed: error => failures.push(error) })
    expect(await sync.want('Lego')).toBe(false)
    expect(sync.held).toBeNull()
    expect(failures).toHaveLength(1)
  })

  it('holds what the server answered for a row added at the press, until a newer list has it', async () => {
    type Row = { id: number, title: string } | null
    let answer: (made: { id: number }) => void = () => {}
    const saved: Row[] = []
    const sync = createSync<Row>(() => new Promise<{ id: number }>(resolve => (answer = resolve)), {
      changed: () => {},
      saved: row => saved.push(row),
      failed: () => {},
    }, { took: (row, made) => row && { ...row, id: (made as { id: number }).id } })
    const before = syncStamp()
    const done = sync.want({ id: -1, title: 'Lego' })
    expect(sync.shown(null)).toEqual({ id: -1, title: 'Lego' })
    await new Promise(resolve => setTimeout(resolve, 0))
    answer({ id: 57 })
    expect(await done).toBe(true)
    expect(sync.shown(null)).toEqual({ id: 57, title: 'Lego' })
    expect(saved).toEqual([{ id: 57, title: 'Lego' }])
    // A list asked for before the server made the row doesn't have it: the row stays.
    sync.refreshed(before)
    expect(sync.shown(null)).toEqual({ id: 57, title: 'Lego' })
    sync.refreshed(syncStamp())
    expect(sync.held).toBeNull()
  })

  it('takes a row added at the press away again when the server refuses it', async () => {
    const { server, sync } = setup<{ id: number } | null>()
    const done = sync.want({ id: -1 })
    await server.settle()
    await server.refuse(new Error('section_limit'))
    expect(await done).toBe(false)
    expect(sync.shown(null)).toBeNull()
  })
})

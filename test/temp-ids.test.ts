import { describe, expect, it } from 'vitest'
import { createTempIds, currentIds, isTemp } from '../shared/utils/temp-ids'

describe('the local ids of rows added at the press', () => {
  it('gives numbers below zero and strings that start with tmp-, never twice', () => {
    const temp = createTempIds()
    const a = temp.number()
    const b = temp.number()
    expect(a).toBeLessThan(0)
    expect(b).toBeLessThan(0)
    expect(a).not.toBe(b)
    const c = temp.text()
    expect(c).toMatch(/^tmp-/)
    expect(temp.text()).not.toBe(c)
    expect([a, c].every(isTemp)).toBe(true)
    expect([12, 'abc'].some(isTemp)).toBe(false)
  })

  it('answers the real id once the server gave one, and null for a row it refused', async () => {
    const temp = createTempIds()
    const wish = temp.number()
    const note = temp.text()
    const waiting = temp.real(wish)
    temp.settle(wish, 57)
    expect(await waiting).toBe(57)
    expect(await temp.real(wish)).toBe(57)
    expect(temp.current(wish)).toBe(57)
    const refused = temp.real(note)
    temp.settle(note, null)
    expect(await refused).toBeNull()
    expect(temp.current(note)).toBeNull()
  })

  it('is the id itself for a row the server made, and while it waits', async () => {
    const temp = createTempIds()
    expect(await temp.real(12)).toBe(12)
    expect(temp.current('abc')).toBe('abc')
    const wish = temp.number()
    expect(temp.current(wish)).toBe(wish)
  })

  it('keeps the first key of a row once it has its real id, so the page doesn’t make it again', () => {
    const temp = createTempIds()
    const wish = temp.number()
    expect(temp.keyOf(wish)).toBe(`tmp${wish}`)
    temp.settle(wish, 57)
    expect(temp.keyOf(57)).toBe(`tmp${wish}`)
    expect(temp.keyOf(58)).toBe(58)
    const note = temp.text()
    temp.settle(note, 'n0Te')
    expect(temp.keyOf('n0Te')).toBe(note)
  })

  it('tells who waits that the row has its id, and which', () => {
    const temp = createTempIds()
    const swaps: [number | string, number | string | null][] = []
    temp.onSettle((from, to) => swaps.push([from, to]))
    const wish = temp.number()
    const section = temp.number()
    temp.settle(wish, 57)
    temp.settle(section, null)
    expect(swaps).toEqual([[wish, 57], [section, null]])
  })

  it('maps ids chosen before the server answered to the rows as they are now, leaving out a refused one', () => {
    const temp = createTempIds()
    const added = temp.number()
    const refused = temp.number()
    const waiting = temp.number()
    temp.settle(added, 57)
    temp.settle(refused, null)
    expect(currentIds([12, added, refused, waiting], temp.current)).toEqual([12, 57, waiting])
  })
})

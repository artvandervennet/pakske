import { describe, expect, it } from 'vitest'
import { gapBefore, shiftsFor, slotOf } from '../shared/utils/drag-gap'

// Three rows of 60 on top of each other, from 100 down to 280.
const rows = [{ top: 100, bottom: 160 }, { top: 160, bottom: 220 }, { top: 220, bottom: 280 }]

describe('which gap a pointer is at', () => {
  it('is before the first box whose middle is below the pointer', () => {
    expect(gapBefore(rows, 0)).toBe(0)
    expect(gapBefore(rows, 129)).toBe(0)
    expect(gapBefore(rows, 131)).toBe(1)
    expect(gapBefore(rows, 249)).toBe(2)
  })

  it('is after the last box past its middle', () => {
    expect(gapBefore(rows, 251)).toBe(3)
    expect(gapBefore(rows, 9999)).toBe(3)
  })

  it('is the only gap there is without boxes', () => {
    expect(gapBefore([], 50)).toBe(0)
  })
})

// Five other items; the dragged one sat between the second and the third (`from` 2).
describe('how far the others move out of the way', () => {
  it('moves the ones between its old place and the gap up, when it goes down', () => {
    expect(shiftsFor(5, 2, 4, 60)).toEqual([0, 0, -60, -60, 0])
    expect(shiftsFor(5, 2, 5, 60)).toEqual([0, 0, -60, -60, -60])
  })

  it('moves the ones between the gap and its old place down, when it goes up', () => {
    expect(shiftsFor(5, 2, 0, 60)).toEqual([60, 60, 0, 0, 0])
    expect(shiftsFor(5, 2, 1, 60)).toEqual([0, 60, 0, 0, 0])
  })

  it('moves nothing while the gap is where it was', () => {
    expect(shiftsFor(5, 2, 2, 60)).toEqual([0, 0, 0, 0, 0])
  })
})

describe('how much room the dragged item leaves', () => {
  it('is from its top to the top of the item under it', () => {
    expect(slotOf({ top: 100, bottom: 160 }, { top: 192 }, null)).toBe(92)
  })

  it('is from the bottom of the item above to its own bottom, at the end', () => {
    expect(slotOf({ top: 300, bottom: 360 }, null, { bottom: 268 })).toBe(92)
  })

  it('is its own height when nothing is near it', () => {
    expect(slotOf({ top: 300, bottom: 364 }, null, null)).toBe(64)
  })
})

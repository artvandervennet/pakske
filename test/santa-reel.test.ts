import { describe, expect, it } from 'vitest'
import { santaReel, santaReelWaits } from '../shared/utils/santa'

const person = (id: number) => ({ id, name: `Persoon ${id}` })
const lotte = person(1)
const jonas = person(2)
const mira = person(3)
const ids = (reel: { id: number }[]) => reel.map(one => one.id)

describe('the reel that rolls through the names before the drawn one shows', () => {
  it('stops on the drawn person', () => {
    expect(santaReel([lotte, jonas, mira], jonas, 20).at(-1)).toBe(jonas)
  })

  it('has as many steps as asked for', () => {
    expect(santaReel([lotte, jonas, mira], jonas, 21)).toHaveLength(21)
  })

  it('goes round the others in their order, then the drawn person, as a real reel does', () => {
    expect(ids(santaReel([lotte, jonas, mira], jonas, 7))).toEqual([2, 1, 3, 2, 1, 3, 2])
  })

  it('never shows the same person twice in a row when there are two', () => {
    const reel = ids(santaReel([lotte, jonas], lotte, 20))
    expect(reel.filter((id, step) => id === reel[step - 1])).toEqual([])
  })

  it('still ends on a drawn person the others don’t include', () => {
    expect(santaReel([lotte, jonas], mira, 20).at(-1)).toBe(mira)
  })
})

describe('how long each step of the reel stays', () => {
  const waits = santaReelWaits(40)
  const total = (steps: number) => santaReelWaits(steps).reduce((sum, wait) => sum + wait, 0)

  it('has a wait between each two steps', () => {
    expect(waits).toHaveLength(39)
  })

  it('starts slowly and gets quicker, like a wheel given a push', () => {
    expect(waits.slice(0, 8)).toEqual(waits.slice(0, 8).toSorted((a, b) => b - a))
  })

  it('gets quicker smoothly, never more than a quarter quicker than the step before', () => {
    expect(waits.slice(1, 9).filter((wait, step) => waits[step]! / wait > 1.25)).toEqual([])
  })

  it('runs at full speed for a while', () => {
    expect(waits.slice(8, 23)).toEqual(Array(15).fill(waits[8]))
  })

  it('stays a little longer at every step towards the end, like a wheel running down', () => {
    const end = waits.slice(-14)
    expect(end.filter((wait, step) => step > 0 && wait <= end[step - 1]!)).toEqual([])
  })

  it('holds the name before the drawn one longest, as if it might stop there', () => {
    expect(Math.max(...waits)).toBe(waits.at(-1))
  })

  it('takes long enough to build up: more than six seconds', () => {
    expect(total(40)).toBeGreaterThan(6000)
  })

  it('is over within eight seconds, even at the most steps', () => {
    expect(total(43)).toBeLessThan(8000)
  })
})

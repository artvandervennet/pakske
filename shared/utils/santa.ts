import type { MyLists } from '../schemas/list'

export function startingList(mine: MyLists | null | undefined): string | null {
  if (!mine) return null
  return mine.lists.some(list => list.token === mine.last) ? mine.last : (mine.lists[0]?.token ?? null)
}

/** How many steps the name reel takes before it stops on the drawn name. */
export const SANTA_REEL_STEPS = 40

/**
 * The person a Secret Santa's name reel shows at each step. It goes round the others in the
 * order given and then the drawn person, as a real reel does, and starts where it has to for
 * the last step to be the drawn one.
 */
export function santaReel<Person extends { id: number }>(people: readonly Person[], pick: Person, steps: number): Person[] {
  const round = [...people.filter(person => person.id !== pick.id), pick]
  // Counted back from the last step, which is the end of a round.
  return Array.from({ length: steps }, (_, step) => round[round.length - 1 - ((steps - 1 - step) % round.length)]!)
}

/**
 * How long each step of the reel stays before the next, in milliseconds. Like a wheel someone
 * gives a push: it gets going over the first steps, runs at full speed, runs down over the last
 * ones, and then holds the name before the drawn one longest, as if it might stop there, before
 * it tips over onto the drawn one. About seven seconds in all.
 */
export function santaReelWaits(steps: number): number[] {
  const fast = 60
  const windUp = 8
  const slowDown = 14
  return Array.from({ length: steps - 1 }, (_, step) => {
    const left = steps - 2 - step
    if (left === 0) return 1300
    if (left < slowDown) return fast + 800 * ((slowDown - left) / slowDown) ** 2.5
    // Over a few more steps than it takes to run down, so the speed builds without a jolt.
    if (step < windUp) return fast + 140 * ((windUp - step) / windUp) ** 2
    return fast
  })
}

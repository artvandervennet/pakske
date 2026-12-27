import type { GivenGroup, GivenIdea, GivenWish, GivingGroup, OwnGift, ToFindPerson } from '../schemas/list'

/** A name as it is compared: without capitals, accents or the spaces around it. */
export const plain = (name: string) => name.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase()

/**
 * Puts what someone wrote down themselves beside what they ticked. A gift goes under the
 * person with that name when the ticks have a group for that one person, whatever the capitals
 * and accents, and under a group of its own after the others when they don't. The match is on
 * the words alone: it is the giver's own page, and nothing is looked up for it.
 */
export function withOwnGifts(groups: (GivenGroup & { ideas?: GivenIdea[] })[], gifts: OwnGift[]): GivingGroup[] {
  const all: GivingGroup[] = groups.map(group => ({ ...group, own: [], ideas: group.ideas ?? [] }))
  const byName = new Map<string, GivingGroup>()
  for (const group of all) {
    if (group.names.length === 1 && !byName.has(plain(group.names[0]!))) byName.set(plain(group.names[0]!), group)
  }
  for (const gift of gifts) {
    const key = plain(gift.forName)
    let group = byName.get(key)
    if (!group) {
      group = { names: [gift.forName], wishes: [], own: [], ideas: [] }
      byName.set(key, group)
      all.push(group)
    }
    group.own.push(gift)
  }
  return all
}

export type GivingState = 'nothing' | 'toBuy' | 'bought'

/** One person, or the people of one list, on the home page: what they get, or that there is nothing yet. */
export interface GivingLine {
  key: string
  names: string[]
  state: GivingState
  bought: number
  total: number
  wishes: GivenWish[]
  own: OwnGift[]
  ideas: GivenIdea[]
  /** Set while there is nothing for them: the account with its lists, or the name that was added. */
  person: ToFindPerson | null
  /**
   * The name a gift that is written down in this line is kept under, or null when it would
   * land on another line: a gift is kept by name alone, so a line for two people, for an
   * account that is gone, or for the second person with a name has no place to write one.
   */
  noteFor: string | null
}

const ORDER: GivingState[] = ['nothing', 'toBuy', 'bought']

/**
 * What someone gives and whom they still look for, as one line per person. Who has nothing
 * comes first, then who has something still to buy, then who is done, by name in each.
 *
 * A line's key is its names as they are compared, so it stays the same from "nothing" to a
 * first gift. A second group with the same names gets a number. Someone with nothing who
 * shares a name with another line is keyed by who they are: a number would pass to their
 * namesake when one of them goes, and the page would take the one for the other. `held` is
 * the state a line is sorted on in place of its own: the page holds a line where it stood
 * while its boxes are ticked, so it doesn't leave from under the pointer.
 */
export function givingLines(given: GivingGroup[], people: ToFindPerson[], held?: ReadonlyMap<string, GivingState>): GivingLine[] {
  const baseOf = (names: string[]) => (names.length ? names.map(plain).join('|') : '~nobody')
  const times = new Map<string, number>()
  for (const names of [...given.map(group => group.names), ...people.map(person => [person.name])]) {
    times.set(baseOf(names), (times.get(baseOf(names)) ?? 0) + 1)
  }
  const used = new Set<string>()
  // A name can be written like another line's key ("Jan~2"): no two lines get the same one.
  const free = (key: string) => {
    while (used.has(key)) key += '~'
    used.add(key)
    return key
  }
  const nth = new Map<string, number>()
  const lines: GivingLine[] = [
    ...given.map((group) => {
      const base = baseOf(group.names)
      const count = (nth.get(base) ?? 0) + 1
      nth.set(base, count)
      const gifts = [...group.wishes, ...group.ideas, ...group.own]
      const bought = gifts.filter(gift => gift.inHand).length
      // Nothing left is nothing yet, not "everything bought".
      const state: GivingState = gifts.length === 0 ? 'nothing' : bought === gifts.length ? 'bought' : 'toBuy'
      // What is written down goes to the first group for that one name: `withOwnGifts`.
      const noteFor = group.names.length === 1 && count === 1 ? group.names[0]! : null
      return { key: free(count === 1 ? base : `${base}~${count}`), names: group.names, state, bought, total: gifts.length, wishes: group.wishes, own: group.own, ideas: group.ideas, person: null, noteFor }
    }),
    ...people.map((person) => {
      const base = baseOf([person.name])
      const alone = times.get(base) === 1
      return {
        key: free(alone ? base : `${base}~${person.kind}${person.id}`),
        names: [person.name],
        state: 'nothing' as const,
        bought: 0,
        total: 0,
        wishes: [],
        own: [],
        ideas: [],
        person,
        noteFor: alone ? person.name : null,
      }
    }),
  ]
  const rank = (line: GivingLine) => ORDER.indexOf(held?.get(line.key) ?? line.state)
  // Whoever has no name left comes after the names.
  const name = (line: GivingLine) => (line.names.length ? line.names.map(plain).join('|') : '\uffff')
  return lines.sort((a, b) => rank(a) - rank(b) || name(a).localeCompare(name(b)) || a.key.localeCompare(b.key))
}

/**
 * How far the giving is: the gifts that are bought out of all of them, and the people who
 * have nothing yet. Everyone has an equal part of the bar, and of someone's part as much is
 * bought as of their gifts, so every box that is ticked moves it. The shares are of the
 * whole bar, the bought one first and then what is found and still to buy.
 */
export function givingProgress(lines: GivingLine[]): { bought: number, total: number, nothing: number, boughtShare: number, foundShare: number } {
  const sum = (of: (line: GivingLine) => number) => lines.reduce((all, line) => all + of(line), 0)
  const withGifts = lines.filter(line => line.total > 0)
  const boughtShare = lines.length ? withGifts.reduce((all, line) => all + line.bought / line.total, 0) / lines.length : 0
  return {
    bought: sum(line => line.bought),
    total: sum(line => line.total),
    nothing: lines.length - withGifts.length,
    boughtShare,
    foundShare: lines.length ? withGifts.length / lines.length - boughtShare : 0,
  }
}

/** The line someone with this name is on: their own before one they share with someone else. */
export function lineNamed(lines: GivingLine[], name: string): GivingLine | undefined {
  const wanted = plain(name)
  return lines.find(line => line.names.length === 1 && plain(line.names[0]!) === wanted)
    ?? lines.find(line => line.names.some(one => plain(one) === wanted))
}

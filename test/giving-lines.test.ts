import { describe, expect, it } from 'vitest'
import type { GivenIdea, GivenWish, GivingGroup, OwnGift, ToFindPerson } from '../shared/schemas/list'
import { givingLines, givingProgress, lineNamed, type GivingState } from '../shared/utils/giving'

let next = 1
const wish = (inHand: boolean): GivenWish => ({ id: next++, title: 'Wens', image: null, mine: 1, inHand, quantity: 1, token: 'tok', listTitle: 'Lijst', removed: false })
const gift = (forName: string, inHand: boolean): OwnGift => ({ id: next++, title: 'Cadeau', forName, inHand })
const group = (names: string[], wishes: GivenWish[] = [], own: OwnGift[] = [], ideas: GivenIdea[] = []): GivingGroup => ({ names, wishes, own, ideas })
const idea = (inHand: boolean): GivenIdea => ({ id: next++, title: 'Idee', image: null, quantity: 1, inHand, token: 'tok', listTitle: 'Lijst', listDeleted: false })
const person = (id: number, name: string): ToFindPerson => ({ kind: 'person', id, name, lists: [{ token: `t${id}`, title: 'Verlanglijst' }] })
const typed = (id: number, name: string): ToFindPerson => ({ kind: 'name', id, name })
const keys = (lines: { key: string }[]) => lines.map(line => line.key)

describe('the people someone gives to, a line each', () => {
  it('counts an idea like any other gift', () => {
    expect(givingLines([group(['Mama'], [wish(true)], [], [idea(false)])], [])[0]).toMatchObject({ state: 'toBuy', bought: 1, total: 2 })
    expect(givingLines([group(['Mama'], [], [], [idea(true)])], [])[0]).toMatchObject({ state: 'bought', bought: 1, total: 1 })
  })

  it('has who has nothing first, then who has something to buy, then who is done, by name in each', () => {
    const given = [
      group(['Papa'], [wish(true)]),
      group(['Mama'], [wish(false)]),
      group(['Lotte'], [wish(true)], [gift('Lotte', false)]),
    ]
    const lines = givingLines(given, [person(1, 'Oma'), typed(2, 'Juf Els')])
    expect(lines.map(line => [line.key, line.state, line.bought, line.total])).toEqual([
      ['juf els', 'nothing', 0, 0],
      ['oma', 'nothing', 0, 0],
      ['lotte', 'toBuy', 1, 2],
      ['mama', 'toBuy', 0, 1],
      ['papa', 'bought', 1, 1],
    ])
    // Everyone has an equal part of the bar: Lotte's is half dark, Papa's all dark, Mama's all light.
    const progress = givingProgress(lines)
    expect(progress).toMatchObject({ bought: 2, total: 4, nothing: 2 })
    expect(progress.boughtShare).toBeCloseTo(0.3)
    expect(progress.foundShare).toBeCloseTo(0.3)
  })

  it('moves the bar with every box that is ticked, not only with the last one of a person', () => {
    const shares = (bought: number) => givingProgress(givingLines([
      group(['Lotte'], [wish(bought > 0), wish(bought > 1), wish(bought > 2)]),
      group(['Mama'], [wish(false)]),
    ], []))
    expect(shares(0)).toMatchObject({ bought: 0, total: 4, nothing: 0, boughtShare: 0, foundShare: 1 })
    expect(shares(2).bought).toBe(2)
    expect(shares(2).boughtShare).toBeCloseTo(1 / 3)
    expect(shares(2).foundShare).toBeCloseTo(2 / 3)
    expect(shares(3).boughtShare).toBeCloseTo(1 / 2)
  })

  it('keeps the person on a line that has nothing, and the gifts on one that has', () => {
    const oma = person(1, 'Oma')
    const mine = gift('Lotte', true)
    const [first, second] = givingLines([group(['Lotte'], [], [mine])], [oma])
    expect(first).toMatchObject({ names: ['Oma'], person: oma, wishes: [], own: [] })
    expect(second).toMatchObject({ names: ['Lotte'], person: null, own: [mine] })
  })

  it('reads someone whose last gift just went as nothing, never as done', () => {
    const lines = givingLines([group(['Lotte'])], [])
    expect(lines).toMatchObject([{ key: 'lotte', state: 'nothing', bought: 0, total: 0, person: null }])
    expect(givingProgress(lines)).toEqual({ bought: 0, total: 0, nothing: 1, boughtShare: 0, foundShare: 0 })
  })

  it('gives two people with one name a line each, and a joint list and an account that is gone their own', () => {
    const lines = givingLines(
      [group(['Art'], [wish(false)]), group(['Art'], [wish(false)]), group(['Art', 'Sis'], [wish(false)]), group([], [wish(false)]), group([], [wish(false)])],
      [person(7, 'art'), person(8, 'Árt')],
    )
    expect(keys(lines).sort()).toEqual(['art', 'art|sis', 'art~2', 'art~person7', 'art~person8', '~nobody', '~nobody~2'])
  })

  it('never hands the key of one namesake to the other when the first goes', () => {
    const both = givingLines([], [person(3, 'Jan'), person(7, 'Jan')])
    const keyOf = (lines: typeof both, id: number) => lines.find(line => line.person?.id === id)!.key
    expect(keyOf(both, 3)).not.toBe(keyOf(both, 7))
    const one = givingLines([], [person(7, 'Jan')])
    expect(keyOf(one, 7)).not.toBe(keyOf(both, 3))
    const beside = givingLines([group(['Jan'], [wish(false)])], [person(7, 'Jan'), typed(2, 'Oma')])
    expect(keys(beside).sort()).toEqual(['jan', 'jan~person7', 'oma'])
  })

  it('keeps every key its own when a name is written like another line\'s key', () => {
    const lines = givingLines([group(['Jan'], [wish(false)]), group(['Jan'], [wish(false)])], [typed(1, 'Jan~2'), typed(2, 'jan|sis'), typed(3, '~nobody')])
    expect(new Set(keys(lines)).size).toBe(lines.length)
    const more = givingLines([group(['Jan', 'Sis'], [wish(false)]), group([], [wish(false)])], [typed(2, 'jan|sis'), typed(3, '~nobody')])
    expect(new Set(keys(more)).size).toBe(more.length)
  })

  it('takes a written-down gift only on the line it would land on', () => {
    const lines = givingLines(
      [group(['Jan'], [wish(false)]), group(['Jan'], [wish(false)]), group(['Art', 'Sis'], [wish(false)]), group([], [wish(false)])],
      [person(7, 'jan'), typed(2, 'Oma'), person(8, 'Piet'), person(9, 'piet')],
    )
    expect(Object.fromEntries(lines.map(line => [line.key, line.noteFor]))).toEqual({
      'jan': 'Jan',
      'jan~2': null,
      'jan~person7': null,
      'art|sis': null,
      '~nobody': null,
      'oma': 'Oma',
      'piet~person8': null,
      'piet~person9': null,
    })
  })

  it('finds the line someone is on by name, alone before with someone else', () => {
    const lines = givingLines([group(['Art', 'Sis'], [wish(false)]), group(['Sis'], [wish(false)])], [typed(2, 'Oma Renée')])
    expect(lineNamed(lines, ' sis ')?.key).toBe('sis')
    expect(lineNamed(lines, 'ART')?.key).toBe('art|sis')
    expect(lineNamed(lines, 'oma renee')?.key).toBe('oma renee')
    expect(lineNamed(lines, 'Opa')).toBeUndefined()
  })

  it('has whoever has no name left after the names', () => {
    const lines = givingLines([group([], [wish(false)]), group(['Zoë'], [wish(false)]), group(['Bert'], [wish(false)])], [])
    expect(keys(lines)).toEqual(['bert', 'zoe', '~nobody'])
  })

  it('keeps one key for someone from nothing to a first gift, whatever the capitals and accents', () => {
    const before = givingLines([], [person(1, 'Oma Renée')])
    const after = givingLines([group(['oma renee'], [], [gift('oma renee', true)])], [])
    expect(keys(before)).toEqual(['oma renee'])
    expect(keys(after)).toEqual(['oma renee'])
  })

  it('leaves a line where it stood when it is held there, with its own state on it', () => {
    const given = [group(['Lotte'], [wish(true), wish(true)]), group(['Mama'], [wish(false)]), group(['Papa'], [wish(true)])]
    expect(keys(givingLines(given, []))).toEqual(['mama', 'lotte', 'papa'])
    const held = new Map<string, GivingState>([['lotte', 'toBuy'], ['papa', 'nothing']])
    const lines = givingLines(given, [], held)
    expect(keys(lines)).toEqual(['papa', 'lotte', 'mama'])
    expect(lines.map(line => line.state)).toEqual(['bought', 'bought', 'toBuy'])
    expect(givingProgress(lines)).toMatchObject({ bought: 3, total: 4, nothing: 0 })
    expect(givingProgress(lines).boughtShare).toBeCloseTo(2 / 3)
  })

  it('is empty for someone who gives nothing and looks for nobody', () => {
    expect(givingLines([], [])).toEqual([])
    expect(givingProgress([])).toEqual({ bought: 0, total: 0, nothing: 0, boughtShare: 0, foundShare: 0 })
  })
})

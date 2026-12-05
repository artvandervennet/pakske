import { describe, expect, it } from 'vitest'
import { aboveTyped, closeField, createDrafts, giveBack, openField, takeBack, unclaimed } from '../shared/utils/refused-drafts'

const refused = (text: string, reason = 'Offline.') => ({ text, reason, onField: false })

describe('what someone typed that the server refused', () => {
  it('is kept per place, in the order it was written, until a field takes it', () => {
    const drafts = createDrafts()
    giveBack(drafts, 'wishes:', refused('Lego'))
    giveBack(drafts, 'wishes:', refused('Puzzel', 'Too long.'))
    giveBack(drafts, 'notes:12', refused('I bring the paper'))
    expect(takeBack(drafts, 'wishes:').map(one => one.text)).toEqual(['Lego', 'Puzzel'])
    expect(takeBack(drafts, 'wishes:')).toEqual([])
    expect(takeBack(drafts, 'notes:12')).toHaveLength(1)
  })

  it('is said on the page while no field for its place is there', () => {
    const drafts = createDrafts()
    giveBack(drafts, 'notes:12', refused('I bring the paper'))
    giveBack(drafts, 'wishes:tmp3', refused('Lego'))
    openField(drafts, 'wishes:tmp3')
    expect(unclaimed(drafts)).toEqual([{ place: 'notes:12', refused: [refused('I bring the paper')] }])
    closeField(drafts, 'wishes:tmp3')
    expect(unclaimed(drafts).map(one => one.place)).toEqual(['notes:12', 'wishes:tmp3'])
  })

  it('counts a place as shown while any of its fields is there', () => {
    const drafts = createDrafts()
    giveBack(drafts, 'wishes:', refused('Lego'))
    openField(drafts, 'wishes:')
    openField(drafts, 'wishes:')
    closeField(drafts, 'wishes:')
    expect(unclaimed(drafts)).toEqual([])
    closeField(drafts, 'wishes:')
    expect(unclaimed(drafts)).toHaveLength(1)
  })

  it('comes back when the field that took it goes before it was sent again', () => {
    const drafts = createDrafts()
    openField(drafts, 'notes:12')
    giveBack(drafts, 'notes:12', refused('I bring the paper'))
    const taken = takeBack(drafts, 'notes:12')
    expect(unclaimed(drafts)).toEqual([])
    // The card folds with the text still in its field.
    for (const one of taken) giveBack(drafts, 'notes:12', one)
    closeField(drafts, 'notes:12')
    expect(unclaimed(drafts)).toEqual([{ place: 'notes:12', refused: taken }])
    // The card opens again: its field takes the text back.
    openField(drafts, 'notes:12')
    expect(takeBack(drafts, 'notes:12')).toEqual(taken)
    expect(unclaimed(drafts)).toEqual([])
  })

  it('goes back into a field above what is typed there now', () => {
    expect(aboveTyped(['First', 'Second'], 'Now')).toBe('First\nSecond\nNow')
    expect(aboveTyped(['First'], '  ')).toBe('First')
    expect(aboveTyped([], 'Now')).toBe('Now')
  })
})

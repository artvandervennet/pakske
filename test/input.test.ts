import { describe, expect, it } from 'vitest'
import { acceptInput, accountDeleteInput, emailChangeInput, fieldErrors, inviteInput, linkInput, placeInput, listInput, listOrderInput, listPatchInput, profileInput, registerInput, sectionInput, sectionPatchInput, targetInput, noticeIdsInput, wishInput, wishPatchInput } from '../shared/schemas/input'

const wish = (over: Record<string, unknown> = {}) => wishInput.safeParse({ title: 'Boek', description: '', urls: [], quantity: 1, ...over })

describe('a wish someone submits', () => {
  it('turns empty optional text into null and trims the title', () => {
    expect(wish({ title: '  Boek  ' }).data).toEqual({ title: 'Boek', description: null, urls: [], quantity: 1 })
  })

  it('needs only a title, and fills in the rest', () => {
    expect(wishInput.parse({ title: '  Boek ' })).toEqual({ title: 'Boek', description: null, urls: [], quantity: 1 })
  })

  it('keeps null as "no limit"', () => {
    expect(wishInput.parse({ title: 'Puzzels', quantity: null }).quantity).toBeNull()
  })

  it('needs a title', () => {
    expect(fieldErrors(wish({ title: '   ' }).error!)).toEqual({ title: 'required' })
  })

  it('takes a title of at most 200 characters, and names a longer one by a code of its own', () => {
    expect(wish({ title: 'x'.repeat(200) }).success).toBe(true)
    expect(wish({ title: ` ${'x'.repeat(200)} ` }).success).toBe(true)
    expect(fieldErrors(wish({ title: 'x'.repeat(201) }).error!)).toEqual({ title: 'title_too_long' })
    expect(fieldErrors(wishPatchInput.safeParse({ title: 'x'.repeat(201) }).error!)).toEqual({ title: 'title_too_long' })
  })

  it('accepts http and https links only', () => {
    expect(wish({ urls: ['https://example.test/x', 'http://example.test/y'] }).success).toBe(true)
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'example.test', '', '   ']) {
      expect(fieldErrors(wish({ urls: ['https://example.test/x', bad] }).error!), bad).toEqual({ urls: 'invalid_url' })
    }
  })

  it('keeps the links in their order, without the spaces around them', () => {
    expect(wish({ urls: [' https://b.example.test/ ', 'https://a.example.test/'] }).data!.urls)
      .toEqual(['https://b.example.test/', 'https://a.example.test/'])
  })

  it('takes at most five links, each at most 2000 characters, each once', () => {
    const link = (n: number) => `https://example.test/${n}`
    expect(wish({ urls: [1, 2, 3, 4, 5].map(link) }).success).toBe(true)
    expect(fieldErrors(wish({ urls: [1, 2, 3, 4, 5, 6].map(link) }).error!)).toEqual({ urls: 'too_many_links' })
    const longest = `https://example.test/${'x'.repeat(2000 - 'https://example.test/'.length)}`
    expect(wish({ urls: [longest] }).success).toBe(true)
    expect(fieldErrors(wish({ urls: [`${longest}x`] }).error!)).toEqual({ urls: 'too_long' })
    expect(fieldErrors(wish({ urls: [link(1), link(2), ` ${link(1)} `] }).error!)).toEqual({ urls: 'duplicate_link' })
  })

  it('refuses links that are not a list of texts', () => {
    expect(wish({ urls: 'https://example.test/x' }).success).toBe(false)
    expect(wish({ urls: [7] }).success).toBe(false)
    expect(wish({ urls: null }).success).toBe(false)
  })

  it('refuses zero and fractions as an amount', () => {
    expect(fieldErrors(wish({ quantity: 0 }).error!)).toEqual({ quantity: 'invalid_amount' })
    expect(fieldErrors(wish({ quantity: 1.5 }).error!)).toEqual({ quantity: 'invalid_amount' })
  })
})

describe('a change to a list someone submits', () => {
  it('holds only what was sent, an emptied note as null', () => {
    expect(listPatchInput.parse({ title: ' Kerst ' })).toEqual({ title: 'Kerst' })
    expect(listPatchInput.parse({ note: ' Maat 128 ' })).toEqual({ note: 'Maat 128' })
    expect(listPatchInput.parse({ note: '  ' })).toEqual({ note: null })
    expect(listPatchInput.parse({ note: null })).toEqual({ note: null })
  })

  it('refuses a change that names nothing, an empty title and a note that is too long', () => {
    expect(listPatchInput.safeParse({}).success).toBe(false)
    expect(fieldErrors(listPatchInput.safeParse({ title: ' ' }).error!)).toEqual({ title: 'required' })
    expect(fieldErrors(listPatchInput.safeParse({ note: 'x'.repeat(1001) }).error!)).toEqual({ note: 'too_long' })
  })
})

describe('a change to a wish someone submits', () => {
  it('holds only the fields that were sent, with nothing filled in', () => {
    expect(wishPatchInput.parse({ title: ' Dik boek ' })).toEqual({ title: 'Dik boek' })
    expect(wishPatchInput.parse({ quantity: null })).toEqual({ quantity: null })
  })

  it('still turns empty text into null', () => {
    expect(wishPatchInput.parse({ description: '' })).toEqual({ description: null })
  })

  it('replaces the links with the list that was sent, and clears them with an empty one', () => {
    expect(wishPatchInput.parse({ urls: ['https://example.test/x'] })).toEqual({ urls: ['https://example.test/x'] })
    expect(wishPatchInput.parse({ urls: [] })).toEqual({ urls: [] })
  })

  it('checks the fields that were sent like a new wish', () => {
    expect(fieldErrors(wishPatchInput.safeParse({ title: '  ' }).error!)).toEqual({ title: 'required' })
    expect(fieldErrors(wishPatchInput.safeParse({ urls: ['javascript:alert(1)'] }).error!)).toEqual({ urls: 'invalid_url' })
    expect(fieldErrors(wishPatchInput.safeParse({ quantity: 0 }).error!)).toEqual({ quantity: 'invalid_amount' })
  })

  it('needs at least one field', () => {
    expect(wishPatchInput.safeParse({}).success).toBe(false)
  })

  it('takes a price as cents in a currency, and null for none', () => {
    expect(wishPatchInput.parse({ price: { cents: 4999, currency: 'EUR' } })).toEqual({ price: { cents: 4999, currency: 'EUR' } })
    expect(wishPatchInput.parse({ price: { cents: 0, currency: 'USD' } })).toEqual({ price: { cents: 0, currency: 'USD' } })
    expect(wishPatchInput.parse({ price: null })).toEqual({ price: null })
  })

  it('refuses a price that is none, each time by the same code', () => {
    for (const price of [
      { cents: -1, currency: 'EUR' },
      { cents: 49.99, currency: 'EUR' },
      { cents: 1_000_000_000, currency: 'EUR' },
      { cents: '4999', currency: 'EUR' },
      { cents: 4999, currency: 'eur' },
      { cents: 4999, currency: 'EURO' },
      { cents: 4999 },
      { cents: 4999, currency: 'EUR', fromLink: true },
      4999,
      '49,99',
    ]) expect(fieldErrors(wishPatchInput.safeParse({ price }).error!), JSON.stringify(price)).toEqual({ price: 'invalid_price' })
  })
})

describe('a group someone submits', () => {
  it('has a name like a list’s title, trimmed, and at most 80 characters', () => {
    expect(sectionInput.parse({ title: '  Games ' })).toEqual({ title: 'Games' })
    expect(fieldErrors(sectionInput.safeParse({ title: '   ' }).error!)).toEqual({ title: 'required' })
    expect(fieldErrors(sectionInput.safeParse({}).error!)).toEqual({ title: 'required' })
    expect(sectionInput.safeParse({ title: 'x'.repeat(80) }).success).toBe(true)
    expect(fieldErrors(sectionInput.safeParse({ title: 'x'.repeat(81) }).error!)).toEqual({ title: 'too_long' })
  })

  it('changes its name, whether it opens folded, or both, and needs one of them', () => {
    expect(sectionPatchInput.parse({ title: ' Spellen ' })).toEqual({ title: 'Spellen' })
    expect(sectionPatchInput.parse({ folded: true })).toEqual({ folded: true })
    expect(sectionPatchInput.parse({ title: 'Spellen', folded: false })).toEqual({ title: 'Spellen', folded: false })
    expect(sectionPatchInput.safeParse({}).success).toBe(false)
    expect(fieldErrors(sectionPatchInput.safeParse({ title: ' ' }).error!)).toEqual({ title: 'required' })
    expect(fieldErrors(sectionPatchInput.safeParse({ folded: 'yes' }).error!)).toEqual({ folded: 'invalid' })
  })
})

describe('the group a new wish goes into', () => {
  it('is a group’s id, or left out for none', () => {
    expect(wishInput.parse({ title: 'Boek', section: 7 }).section).toBe(7)
    expect(wishInput.parse({ title: 'shop.example', urls: ['https://shop.example/lamp'], titleFromLink: true }).titleFromLink).toBe(true)
    expect(wishInput.safeParse({ title: 'Boek', titleFromLink: 'yes' }).success).toBe(false)
    expect(wishInput.parse({ title: 'Boek' })).not.toHaveProperty('section')
  })

  it('is never something other than a positive whole number', () => {
    for (const section of [0, -1, 1.5, '7', null]) expect(fieldErrors(wish({ section }).error!)).toEqual({ section: 'invalid' })
  })
})

describe('a list’s new order someone submits', () => {
  const ids = (n: number, from = 1) => Array.from({ length: n }, (_, i) => from + i)
  const groups = (n: number) => ids(n).map(id => ({ id, wishIds: [] }))

  it('takes the wishes without a group and the groups with theirs, the groups left out as none', () => {
    expect(listOrderInput.parse({ wishIds: [2, 1] })).toEqual({ wishIds: [2, 1], sections: [] })
    expect(listOrderInput.parse({ wishIds: [], sections: [{ id: 3, wishIds: [1] }] })).toEqual({ wishIds: [], sections: [{ id: 3, wishIds: [1] }] })
  })

  it('takes 200 wishes and refuses 201, also spread over the groups', () => {
    expect(listOrderInput.safeParse({ wishIds: ids(200) }).success).toBe(true)
    expect(fieldErrors(listOrderInput.safeParse({ wishIds: ids(201) }).error!)).toEqual({ wishIds: 'too_long' })
    expect(listOrderInput.safeParse({ wishIds: ids(100), sections: [{ id: 1, wishIds: ids(100, 101) }] }).success).toBe(true)
    expect(fieldErrors(listOrderInput.safeParse({ wishIds: ids(101), sections: [{ id: 1, wishIds: ids(100, 102) }] }).error!)).toEqual({ '': 'too_long' })
  })

  it('takes 30 groups and refuses 31', () => {
    expect(listOrderInput.safeParse({ wishIds: [], sections: groups(30) }).success).toBe(true)
    expect(fieldErrors(listOrderInput.safeParse({ wishIds: [], sections: groups(31) }).error!)).toEqual({ sections: 'too_long' })
  })

  it('refuses a wish twice, also in two groups, and a group twice', () => {
    expect(fieldErrors(listOrderInput.safeParse({ wishIds: [1, 1] }).error!)).toEqual({ '': 'invalid' })
    expect(fieldErrors(listOrderInput.safeParse({ wishIds: [1], sections: [{ id: 1, wishIds: [1] }] }).error!)).toEqual({ '': 'invalid' })
    expect(fieldErrors(listOrderInput.safeParse({ wishIds: [], sections: [{ id: 1, wishIds: [2] }, { id: 2, wishIds: [2] }] }).error!)).toEqual({ '': 'invalid' })
    expect(fieldErrors(listOrderInput.safeParse({ wishIds: [], sections: [{ id: 1, wishIds: [] }, { id: 1, wishIds: [2] }] }).error!)).toEqual({ '': 'invalid' })
  })

  it('needs something to put in order', () => {
    expect(fieldErrors(listOrderInput.safeParse({ wishIds: [] }).error!)).toEqual({ '': 'required' })
  })
})

describe('a list someone submits', () => {
  it('names a list', () => {
    expect(fieldErrors(listInput.safeParse({ title: '   ' }).error!)).toEqual({ title: 'required' })
  })
})

describe('the list a wish should land on', () => {
  it('is one of the person\'s lists, or a new one with a name', () => {
    expect(targetInput.parse({ list: 'abc' })).toEqual({ list: 'abc' })
    expect(targetInput.parse({ newList: '  Samen ' })).toEqual({ newList: 'Samen' })
  })

  it('is not both, and not nothing', () => {
    expect(targetInput.safeParse({ list: 'abc', newList: 'Samen' }).success).toBe(false)
    expect(targetInput.safeParse({}).success).toBe(false)
  })

  it('needs a name for a new list and a list for an existing one', () => {
    expect(fieldErrors(targetInput.safeParse({ newList: '   ' }).error!)).toEqual({ newList: 'required' })
    expect(fieldErrors(targetInput.safeParse({ list: '' }).error!)).toEqual({ list: 'required' })
    expect(fieldErrors(targetInput.safeParse({ list: 'x'.repeat(65) }).error!)).toEqual({ list: 'too_long' })
    expect(fieldErrors(targetInput.safeParse({ newList: 'x'.repeat(81) }).error!)).toEqual({ newList: 'too_long' })
  })
})

describe('a link that shares wishes or a list', () => {
  it('is for 1 to 50 wishes, as copies unless it says together, or for the list', () => {
    expect(inviteInput.parse({ kind: 'wishes', wishIds: [3, 7] })).toEqual({ kind: 'wishes', mode: 'copy', wishIds: [3, 7] })
    expect(inviteInput.parse({ kind: 'wishes', mode: 'linked', wishIds: [3] })).toEqual({ kind: 'wishes', mode: 'linked', wishIds: [3] })
    expect(inviteInput.parse({ kind: 'wishes', mode: 'copy', wishIds: [3] })).toEqual({ kind: 'wishes', mode: 'copy', wishIds: [3] })
    expect(fieldErrors(inviteInput.safeParse({ kind: 'wishes', mode: 'both', wishIds: [3] }).error!)).toEqual({ mode: 'invalid' })
    expect(inviteInput.parse({ kind: 'list' })).toEqual({ kind: 'list' })
    expect(inviteInput.safeParse({ kind: 'wishes', wishIds: Array.from({ length: 50 }, (_, i) => i + 1) }).success).toBe(true)
    expect(fieldErrors(inviteInput.safeParse({ kind: 'wishes', wishIds: [] }).error!)).toEqual({ wishIds: 'required' })
    expect(fieldErrors(inviteInput.safeParse({ kind: 'wishes', wishIds: Array.from({ length: 51 }, (_, i) => i + 1) }).error!)).toEqual({ wishIds: 'too_long' })
    for (const bad of [0, -1, 1.5, '3']) {
      expect(inviteInput.safeParse({ kind: 'wishes', wishIds: [bad] }).success).toBe(false)
    }
    expect(inviteInput.safeParse({ kind: 'list', wishIds: [1] }).success).toBe(false)
    expect(inviteInput.safeParse({ kind: 'list', mode: 'copy' }).success).toBe(false)
    expect(inviteInput.safeParse({ kind: 'other' }).success).toBe(false)
  })

  it('is accepted onto a list of the person\'s, or with nothing for a list link', () => {
    expect(acceptInput.parse({})).toEqual({ target: null })
    expect(acceptInput.parse({ list: 'abc' })).toEqual({ target: { list: 'abc' } })
    expect(acceptInput.parse({ newList: '  Samen ' })).toEqual({ target: { newList: 'Samen' } })
    expect(acceptInput.safeParse({ other: 1 }).success).toBe(false)
    expect(acceptInput.safeParse({ list: 'abc', newList: 'Samen' }).success).toBe(false)
    expect(fieldErrors(acceptInput.safeParse({ newList: '   ' }).error!)).toEqual({ newList: 'required' })
    expect(fieldErrors(acceptInput.safeParse({ list: '' }).error!)).toEqual({ list: 'required' })
  })

  it('can name which of the wishes to take: at least one, each once, 50 at most', () => {
    expect(acceptInput.parse({ list: 'abc', wishIds: [7, 3] })).toEqual({ target: { list: 'abc' }, wishIds: [7, 3] })
    expect(acceptInput.parse({ newList: 'Samen', wishIds: [3] })).toEqual({ target: { newList: 'Samen' }, wishIds: [3] })
    expect(acceptInput.safeParse({ list: 'abc', wishIds: Array.from({ length: 50 }, (_, i) => i + 1) }).success).toBe(true)
    expect(fieldErrors(acceptInput.safeParse({ list: 'abc', wishIds: [] }).error!)).toEqual({ wishIds: 'required' })
    expect(fieldErrors(acceptInput.safeParse({ list: 'abc', wishIds: Array.from({ length: 51 }, (_, i) => i + 1) }).error!)).toEqual({ wishIds: 'too_long' })
    expect(fieldErrors(acceptInput.safeParse({ newList: 'Samen', wishIds: [3, 3] }).error!)).toEqual({ wishIds: 'invalid' })
    for (const bad of [0, -1, 1.5, '3']) {
      expect(acceptInput.safeParse({ list: 'abc', wishIds: [bad] }).success).toBe(false)
    }
    expect(acceptInput.safeParse({ wishIds: [3] }).success).toBe(false)
  })
})

describe('a registration someone submits', () => {
  const valid = { email: ' Art@Example.Test ', displayName: ' Art ', password: 'correct horse' }

  it('lowercases the email and trims the name', () => {
    expect(registerInput.parse(valid)).toMatchObject({ email: 'art@example.test', displayName: 'Art' })
  })

  it('takes a password from 8 characters', () => {
    expect(registerInput.safeParse({ ...valid, password: '12345678' }).success).toBe(true)
    expect(fieldErrors(registerInput.safeParse({ ...valid, password: '1234567' }).error!)).toEqual({ password: 'password_short' })
  })

  it('carries the language of the page, Dutch when it says nothing', () => {
    expect(registerInput.parse(valid).locale).toBe('nl')
    expect(registerInput.parse({ ...valid, locale: 'en' }).locale).toBe('en')
    expect(registerInput.safeParse({ ...valid, locale: 'fr' }).success).toBe(false)
  })

  it('names each field that is wrong', () => {
    const result = registerInput.safeParse({ email: 'nope', displayName: '', password: 'short' })
    expect(fieldErrors(result.error!)).toEqual({
      email: 'invalid_email',
      displayName: 'required',
      password: 'password_short',
    })
  })
})

describe('a change to the profile someone submits', () => {
  it('holds only what was sent', () => {
    expect(profileInput.parse({ displayName: ' Art ' })).toEqual({ displayName: 'Art' })
    expect(profileInput.parse({ anonymousDefault: true })).toEqual({ anonymousDefault: true })
    expect(profileInput.parse({ currency: 'USD' })).toEqual({ currency: 'USD' })
    expect(fieldErrors(profileInput.safeParse({ currency: 'XYZ' }).error!)).toEqual({ currency: 'invalid' })
    expect(profileInput.parse({ displayName: 'Art', anonymousDefault: false })).toEqual({ displayName: 'Art', anonymousDefault: false })
  })

  it('needs something, a name that is one, and a yes or no', () => {
    expect(profileInput.safeParse({}).success).toBe(false)
    expect(fieldErrors(profileInput.safeParse({ displayName: '  ' }).error!)).toEqual({ displayName: 'required' })
    expect(fieldErrors(profileInput.safeParse({ anonymousDefault: 'yes' }).error!)).toEqual({ anonymousDefault: 'invalid' })
  })
})

describe('what Settings asks before a change to the account itself', () => {
  it('takes a new address, with the current password when there is one', () => {
    expect(emailChangeInput.parse({ email: ' Art@New.Test ' })).toEqual({ email: 'art@new.test', locale: 'nl' })
    expect(emailChangeInput.parse({ email: 'art@new.test', currentPassword: 'correct horse', locale: 'en' })).toEqual({ email: 'art@new.test', currentPassword: 'correct horse', locale: 'en' })
    expect(fieldErrors(emailChangeInput.safeParse({ email: 'nope', currentPassword: '' }).error!)).toEqual({ email: 'invalid_email', currentPassword: 'required' })
  })

  it('deletes the account on the current password, or on nothing for an account without one', () => {
    expect(accountDeleteInput.parse({})).toEqual({})
    expect(accountDeleteInput.parse({ currentPassword: 'correct horse' })).toEqual({ currentPassword: 'correct horse' })
    expect(fieldErrors(accountDeleteInput.safeParse({ currentPassword: '' }).error!)).toEqual({ currentPassword: 'required' })
  })
})

describe('the notices "clear all" names', () => {
  it('are a list of ids, at least one and at most 500', () => {
    expect(noticeIdsInput.parse({ ids: ['a', 'b'] })).toEqual({ ids: ['a', 'b'] })
    expect(fieldErrors(noticeIdsInput.safeParse({ ids: [] }).error!)).toEqual({ ids: 'required' })
    expect(fieldErrors(noticeIdsInput.safeParse({}).error!)).toEqual({ ids: 'required' })
    expect(fieldErrors(noticeIdsInput.safeParse({ ids: Array.from({ length: 501 }, (_, i) => `n${i}`) }).error!)).toEqual({ ids: 'too_long' })
    expect(noticeIdsInput.safeParse({ ids: [7] }).success).toBe(false)
    expect(noticeIdsInput.safeParse({ ids: ['a'], all: true }).success).toBe(false)
  })
})

describe('linking and placing', () => {
  it('links openly unless it says otherwise', () => {
    expect(linkInput.parse({ list: 'abc' })).toEqual({ target: { list: 'abc' }, hidden: false })
    expect(linkInput.parse({ newList: ' Samen ', hidden: true })).toEqual({ target: { newList: 'Samen' }, hidden: true })
    expect(linkInput.safeParse({ list: 'abc', newList: 'Samen' }).success).toBe(false)
  })

  it('places wishes on one list, and must say whether that shows', () => {
    expect(placeInput.parse({ list: 'abc', wishIds: [1, 2], shown: false })).toEqual({ target: { list: 'abc' }, wishIds: [1, 2], shown: false })
    expect(placeInput.safeParse({ list: 'abc', wishIds: [1] }).success).toBe(false)
    expect(placeInput.safeParse({ list: 'abc', wishIds: [], shown: true }).success).toBe(false)
    expect(placeInput.safeParse({ wishIds: [1], shown: true }).success).toBe(false)
  })
})

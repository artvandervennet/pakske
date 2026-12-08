import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

type Messages = { [key: string]: string | Messages }
const load = (lang: string): Messages => JSON.parse(readFileSync(`i18n/locales/${lang}.json`, 'utf8'))

function flatten(messages: Messages, prefix = ''): [string, string][] {
  return Object.entries(messages).flatMap(([key, value]) =>
    typeof value === 'string' ? [[prefix + key, value] as [string, string]] : flatten(value, `${prefix}${key}.`))
}

const nl = flatten(load('nl'))
const en = flatten(load('en'))

describe('what the server refuses', () => {
  const codes = [...readFileSync('server/domain/errors.ts', 'utf8').matchAll(/\| '([a-z_]+)'/g)].map(match => match[1]!)
  const elsewhere = ['quantity_exceeded', 'wish_removed']

  it.each(codes.filter(code => !elsewhere.includes(code)))('%s has a sentence in both languages', (code) => {
    expect(nl.some(([key]) => key === `errors.${code}`), 'nl').toBe(true)
    expect(en.some(([key]) => key === `errors.${code}`), 'en').toBe(true)
  })
})

describe('the sentences in both languages', () => {
  it('have the same keys, so no page falls back to the other language', () => {
    expect(en.map(([key]) => key)).toEqual(nl.map(([key]) => key))
  })

  it.each([...nl.map(([key, text]) => [`nl ${key}`, text]), ...en.map(([key, text]) => [`en ${key}`, text])])('%s uses round top quotes only', (_key, text) => {
    expect(text).not.toMatch(/["'„‚«»‹›`´]/)
  })
})

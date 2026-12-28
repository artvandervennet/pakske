import en from '../../i18n/locales/en.json'
import nl from '../../i18n/locales/nl.json'
import type { Translate } from '../../shared/utils/wish-line'
import type { AccountLocale } from './users'

const MESSAGES: Record<AccountLocale, unknown> = { nl, en }

/** The site's own words, for a mail that repeats what a page says: named values, and the forms of a plural by `|`. */
export function wordsOf(locale: AccountLocale): Translate {
  return (key: string, ...rest: unknown[]) => {
    const message = key.split('.').reduce<unknown>((at, part) => (at as Record<string, unknown> | undefined)?.[part], MESSAGES[locale])
    if (typeof message !== 'string') throw new Error(`no words for ${key}`)
    const values = rest.find((one): one is Record<string, unknown> => typeof one === 'object' && one !== null) ?? {}
    const n = rest.find((one): one is number => typeof one === 'number') ?? 1
    const forms = message.split(' | ')
    // As vue-i18n picks: of two forms the first is for one, of three the first is for none.
    const form = forms.length === 1 ? 0 : forms.length === 2 ? (n === 1 ? 0 : 1) : Math.min(n, forms.length - 1)
    return forms[form]!.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? (name === 'n' ? n : '')))
  }
}

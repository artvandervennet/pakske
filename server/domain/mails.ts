import { entryHtml, entryText, releaseAnchor } from '../../shared/utils/changelog'
import { formatPrice } from '../../shared/utils/price'
import { SITE_LANGUAGES, pathIn } from '../../shared/utils/seo'
import { xmlEscape } from '../../shared/utils/xml'
import type { ChangelogNews } from './changelog-mail'
import type { Digest } from './follows'
import type { HolidayRecipient } from './holiday-mail'
import type { AccountLocale } from './users'

export interface MailText { subject: string, html: string, text: string }

/** Where a mail's links go: `site` has no slash at its end. */
export interface MailLinks { site: string, unsubscribe: string }

const SHOWN_PER_LIST = 20

const WORDS = {
  nl: {
    hello: (name: string) => `Dag ${name},`,
    updatesSubject: (names: string) => `Nieuwe wensen van ${names}`,
    updatesNobody: 'Nieuwe wensen',
    updatesLead: 'Dit kwam erbij op de lijsten die je volgt.',
    added: (names: string, n: number) => `${names} voegde${names.includes(' en ') ? 'n' : ''} ${n === 1 ? '1 wens' : `${n} wensen`} toe`,
    addedNobody: (n: number) => n === 1 ? '1 nieuwe wens' : `${n} nieuwe wensen`,
    on: 'Op',
    more: (n: number) => n === 1 ? 'en nog 1 wens' : `en nog ${n} wensen`,
    updatesWhy: 'Je krijgt deze mail omdat je deze lijsten volgt op Pakske. Hij komt hoogstens één keer per dag.',
    updatesStop: 'Geen mails meer over nieuwe wensen',
    holidaySubject: 'Zet je je wensen weer op Pakske?',
    holidayLead: 'De feestdagen komen eraan. Zet op je lijst wat je graag krijgt, en deel de link met je familie en vrienden. Zij zien van elkaar wat al gekocht is, jij niet.',
    holidayTidy: 'Staat je lijst van vorig jaar er nog? Haal eraf wat je al hebt.',
    holidayButton: 'Naar mijn lijsten',
    holidayWhy: 'Je krijgt deze mail één keer per jaar omdat je een account hebt op Pakske.',
    holidayStop: 'Deze herinnering niet meer krijgen',
    changelogSubject: (versions: string, n: number) => `Nieuw op Pakske: ${n === 1 ? 'versie' : 'versies'} ${versions}`,
    changelogLead: 'Dit is er veranderd. De regels zelf zijn in het Engels.',
    changelogFeatures: 'Nieuw',
    changelogFixes: 'Hersteld',
    changelogAll: 'Alle versies bekijken',
    changelogWhy: 'Je krijgt deze mail omdat je de nieuwe versies van Pakske volgt. Hij komt hoogstens één keer per dag.',
    changelogStop: 'Geen mails meer over nieuwe versies',
  },
  en: {
    hello: (name: string) => `Hi ${name},`,
    updatesSubject: (names: string) => `New wishes from ${names}`,
    updatesNobody: 'New wishes',
    updatesLead: 'This is new on the lists you follow.',
    added: (names: string, n: number) => `${names} added ${n === 1 ? '1 wish' : `${n} wishes`}`,
    addedNobody: (n: number) => n === 1 ? '1 new wish' : `${n} new wishes`,
    on: 'On',
    more: (n: number) => n === 1 ? 'and 1 more wish' : `and ${n} more wishes`,
    updatesWhy: 'You get this email because you follow these lists on Pakske. It comes once a day at most.',
    updatesStop: 'No more emails about new wishes',
    holidaySubject: 'Will you put your wishes on Pakske again?',
    holidayLead: 'The holidays are coming. Put what you would like on your list, and share the link with your family and friends. They see from each other what has been bought. You don’t.',
    holidayTidy: 'Is last year’s list still there? Take off what you already have.',
    holidayButton: 'Go to my lists',
    holidayWhy: 'You get this email once a year because you have an account on Pakske.',
    holidayStop: 'Stop getting this reminder',
    changelogSubject: (versions: string, n: number) => `New on Pakske: ${n === 1 ? 'version' : 'versions'} ${versions}`,
    changelogLead: 'This is what changed.',
    changelogFeatures: 'New',
    changelogFixes: 'Fixed',
    changelogAll: 'See every version',
    changelogWhy: 'You get this email because you follow the new versions of Pakske. It comes once a day at most.',
    changelogStop: 'No more emails about new versions',
  },
} satisfies Record<AccountLocale, object>

const names = (list: string[], locale: AccountLocale) => new Intl.ListFormat(locale, { type: 'conjunction' }).format(list)

/** A line end in a name would end the subject early. */
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim()

const prefixOf = (locale: AccountLocale) => SITE_LANGUAGES.find(one => one.code === locale)!.prefix

// Mail programs read styles from the tags alone, and drop most of what a page can do.
const INK = '#2d0c0d'
const MUTED = '#925a5a'
const ACCENT = '#722329'
const link = (href: string, words: string, style = '') => `<a href="${xmlEscape(href)}" style="color:${ACCENT};${style}">${xmlEscape(words)}</a>`

function frame(locale: AccountLocale, parts: { subject: string, preview: string, body: string, why: string, stop: string, unsubscribe: string }): string {
  return `<!DOCTYPE html>
<html lang="${locale}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${xmlEscape(parts.subject)}</title></head>
<body style="margin:0;padding:0;background:#ffe5e3;color:${INK};font-family:Georgia,'Times New Roman',serif;font-size:17px;line-height:1.5">
<div style="display:none;max-height:0;overflow:hidden">${xmlEscape(parts.preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fcf5f4;border-radius:12px"><tr><td style="padding:28px 24px">
<p style="margin:0 0 20px;font-size:22px;font-weight:bold;color:${ACCENT}">Pakske</p>
${parts.body}
</td></tr></table>
<p style="max-width:512px;margin:20px auto 0;font-size:14px;color:${MUTED}">${xmlEscape(parts.why)}<br>${link(parts.unsubscribe, parts.stop)}</p>
</td></tr></table>
</body>
</html>`
}

export function updatesMail(digest: Pick<Digest, 'user' | 'lists'>, links: MailLinks): MailText {
  const { user, lists } = digest
  const { locale } = user
  const words = WORDS[locale]
  const listUrl = (token: string) => links.site + pathIn(prefixOf(locale), `/l/${token}`)

  // By who the lists belong to, so someone with two lists is one heading.
  const groups = new Map<string, { owners: string[], lists: typeof lists }>()
  for (const list of lists) {
    const key = JSON.stringify(list.owners)
    const group = groups.get(key) ?? { owners: list.owners, lists: [] }
    group.lists.push(list)
    groups.set(key, group)
  }
  const blocks = [...groups.values()].map((group) => {
    const n = group.lists.reduce((sum, list) => sum + list.wishes.length, 0)
    return { heading: group.owners.length ? words.added(names(group.owners.map(oneLine), locale), n) : words.addedNobody(n), lists: group.lists }
  })
  const people = [...new Set(lists.flatMap(list => list.owners.map(oneLine)))]
  const subject = people.length ? words.updatesSubject(names(people, locale)) : words.updatesNobody
  const price = (wish: Digest['lists'][number]['wishes'][number]) => wish.price ? formatPrice(wish.price, locale) : ''

  const html = blocks.map(block => `<h2 style="margin:28px 0 4px;font-size:20px;line-height:1.3">${xmlEscape(block.heading)}</h2>
${block.lists.map(list => `<p style="margin:0 0 8px;font-size:15px;color:${MUTED}">${words.on} ${link(listUrl(list.token), list.title)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px">
${list.wishes.slice(0, SHOWN_PER_LIST).map(wish => `<tr><td style="padding:10px 0;border-top:1px solid #e6cdcd">${link(`${listUrl(list.token)}#wish-${wish.id}`, wish.title, 'font-weight:bold')}</td><td align="right" style="padding:10px 0 10px 12px;border-top:1px solid #e6cdcd;white-space:nowrap;color:${MUTED}">${xmlEscape(price(wish))}</td></tr>`).join('\n')}
${list.wishes.length > SHOWN_PER_LIST ? `<tr><td colspan="2" style="padding:10px 0;border-top:1px solid #e6cdcd">${link(listUrl(list.token), words.more(list.wishes.length - SHOWN_PER_LIST))}</td></tr>` : ''}
</table>`).join('\n')}`).join('\n')

  const text = blocks.map(block => [
    block.heading,
    ...block.lists.flatMap(list => [
      `${words.on} ${oneLine(list.title)}: ${listUrl(list.token)}`,
      ...list.wishes.slice(0, SHOWN_PER_LIST).map(wish => `- ${oneLine(wish.title)}${price(wish) ? ` (${price(wish)})` : ''}\n  ${listUrl(list.token)}#wish-${wish.id}`),
      ...(list.wishes.length > SHOWN_PER_LIST ? [`- ${words.more(list.wishes.length - SHOWN_PER_LIST)}`] : []),
    ]),
  ].join('\n')).join('\n\n')

  return {
    subject,
    html: frame(locale, {
      subject,
      preview: blocks.map(block => block.heading).join(', '),
      body: `<p style="margin:0 0 8px">${xmlEscape(words.hello(oneLine(user.displayName)))}</p>\n<p style="margin:0">${words.updatesLead}</p>\n${html}`,
      why: words.updatesWhy,
      stop: words.updatesStop,
      unsubscribe: links.unsubscribe,
    }),
    text: `${words.hello(oneLine(user.displayName))}\n\n${words.updatesLead}\n\n${text}\n\n--\n${words.updatesWhy}\n${words.updatesStop}: ${links.unsubscribe}\n`,
  }
}

export function holidayMail(user: Pick<HolidayRecipient, 'displayName' | 'locale'>, links: MailLinks): MailText {
  const { locale } = user
  const words = WORDS[locale]
  const page = links.site + pathIn(prefixOf(locale), '/lists')
  const hello = words.hello(oneLine(user.displayName))
  return {
    subject: words.holidaySubject,
    html: frame(locale, {
      subject: words.holidaySubject,
      preview: words.holidayLead,
      body: `<p style="margin:0 0 12px">${xmlEscape(hello)}</p>
<p style="margin:0 0 12px">${words.holidayLead}</p>
<p style="margin:0 0 24px">${words.holidayTidy}</p>
<p style="margin:0"><a href="${xmlEscape(page)}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:${ACCENT};color:#ffffff;text-decoration:none;font-weight:bold">${words.holidayButton}</a></p>`,
      why: words.holidayWhy,
      stop: words.holidayStop,
      unsubscribe: links.unsubscribe,
    }),
    text: `${hello}\n\n${words.holidayLead}\n\n${words.holidayTidy}\n\n${words.holidayButton}: ${page}\n\n--\n${words.holidayWhy}\n${words.holidayStop}: ${links.unsubscribe}\n`,
  }
}

export function changelogMail(news: { user: Pick<ChangelogNews['user'], 'displayName' | 'locale'>, releases: ChangelogNews['releases'] }, links: MailLinks): MailText {
  const { user: { locale, displayName }, releases } = news
  const words = WORDS[locale]
  const page = links.site + pathIn(prefixOf(locale), '/changelog')
  const hello = words.hello(oneLine(displayName))
  const subject = words.changelogSubject(names(releases.map(release => release.version), locale), releases.length)
  const blocks = releases.map(release => ({
    title: `Pakske ${release.version}`,
    url: `${page}#${releaseAnchor(release.version)}`,
    groups: [
      { title: words.changelogFeatures, entries: release.features },
      { title: words.changelogFixes, entries: release.fixes },
      { title: '', entries: release.other },
    ].filter(group => group.entries.length),
  }))
  return {
    subject,
    html: frame(locale, {
      subject,
      preview: words.changelogLead,
      body: `<p style="margin:0 0 8px">${xmlEscape(hello)}</p>
<p style="margin:0">${words.changelogLead}</p>
${blocks.map(block => `<h2 style="margin:28px 0 4px;font-size:20px;line-height:1.3">${link(block.url, block.title)}</h2>
${block.groups.map(group => `${group.title ? `<h3 style="margin:16px 0 4px;font-size:15px;color:${MUTED}">${group.title}</h3>\n` : ''}<ul lang="en" style="margin:0;padding:0 0 0 20px">
${group.entries.map(entry => `<li style="margin:0 0 10px">${entryHtml(entry, `color:${ACCENT}`)}</li>`).join('\n')}
</ul>`).join('\n')}`).join('\n')}
<p style="margin:24px 0 0">${link(page, words.changelogAll)}</p>`,
      why: words.changelogWhy,
      stop: words.changelogStop,
      unsubscribe: links.unsubscribe,
    }),
    text: `${hello}\n\n${words.changelogLead}\n\n${blocks.map(block => [
      `${block.title}: ${block.url}`,
      ...block.groups.flatMap(group => [...(group.title ? [group.title] : []), ...group.entries.map(entry => `- ${entryText(entry)}`)]),
    ].join('\n')).join('\n\n')}\n\n--\n${words.changelogWhy}\n${words.changelogStop}: ${links.unsubscribe}\n`,
  }
}

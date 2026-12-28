import { entryHtml, entryText, releaseAnchor } from '../../shared/utils/changelog'
import type { NewWish, NoticeView } from '../../shared/schemas/list'
import { noticeLine, noticePath } from '../../shared/utils/notice-line'
import { formatPrice } from '../../shared/utils/price'
import { SITE_LANGUAGES, pathIn } from '../../shared/utils/seo'
import { xmlEscape } from '../../shared/utils/xml'
import type { ChangelogNews } from './changelog-mail'
import type { HolidayRecipient } from './holiday-mail'
import { wordsOf } from './mail-words'
import type { MailedRequest, NoticeNews } from './notice-mail'
import type { AccountLocale } from './users'

export interface MailText { subject: string, html: string, text: string }

/** Where a mail's links go: `site` has no slash at its end. */
export interface MailLinks { site: string, unsubscribe: string }

const SHOWN_PER_LIST = 20

const WORDS = {
  nl: {
    hello: (name: string) => `Dag ${name},`,
    wishesSubject: (names: string) => `Nieuwe wensen van ${names}`,
    wishesNobody: 'Nieuwe wensen',
    noticesSubject: (n: number) => `${n} nieuwe meldingen op Pakske`,
    noticesLead: 'Dit staat bij je meldingen, en je las het nog niet.',
    noticesOther: 'Ook nieuw',
    more: (n: number) => n === 1 ? 'en nog 1 wens' : `en nog ${n} wensen`,
    noticesWhy: 'Je krijgt deze mail op een dag dat er meldingen zijn die je nog niet las, hoogstens één keer per dag.',
    noticesStop: 'Geen mails meer over meldingen',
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
    wishesSubject: (names: string) => `New wishes from ${names}`,
    wishesNobody: 'New wishes',
    noticesSubject: (n: number) => `${n} new notices on Pakske`,
    noticesLead: 'These are your new notices that you haven’t read yet.',
    noticesOther: 'Also new',
    more: (n: number) => n === 1 ? 'and 1 more wish' : `and ${n} more wishes`,
    noticesWhy: 'You get this email on a day with notices you haven’t read, once a day at most.',
    noticesStop: 'No more emails about notices',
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

export function noticesMail(news: { user: Pick<NoticeNews['user'], 'displayName' | 'locale'>, notices: NoticeView[], requests: Pick<MailedRequest, 'from'>[] }, links: MailLinks): MailText {
  const { user: { locale, displayName }, notices, requests } = news
  const words = WORDS[locale]
  const t = wordsOf(locale)
  const url = (path: string) => links.site + pathIn(prefixOf(locale), path)
  const price = (wish: NewWish) => wish.price ? formatPrice(wish.price, locale) : ''

  const added = notices.flatMap(notice => notice.wishes?.length && notice.token
    ? [{ line: oneLine(noticeLine(notice, t, locale)), list: url(`/l/${notice.token}`), owners: notice.owners ?? [], wishes: notice.wishes }]
    : [])
  const other = [
    ...requests.map(request => ({ line: oneLine(t('friends.wants', { name: request.from })), href: url('/friends') })),
    ...notices.filter(notice => !notice.wishes?.length).map((notice) => {
      const path = noticePath(notice)
      return { line: oneLine(noticeLine(notice, t, locale)), href: path === null ? null : url(path) }
    }),
  ]
  const people = [...new Set(added.flatMap(block => block.owners.map(oneLine)))]
  const lines = [...added, ...other].map(one => one.line)
  const subject = !other.length
    ? people.length ? words.wishesSubject(names(people, locale)) : words.wishesNobody
    : lines.length === 1 ? lines[0]! : words.noticesSubject(lines.length)
  const hello = words.hello(oneLine(displayName))

  const row = 'padding:10px 0;border-top:1px solid #e6cdcd'
  const table = (rows: string[]) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px">\n${rows.join('\n')}\n</table>`
  const heading = (inner: string) => `<h2 style="margin:28px 0 12px;font-size:20px;line-height:1.3">${inner}</h2>`
  const html = [
    ...added.map(block => heading(link(block.list, block.line, 'text-decoration:none')) + table([
      ...block.wishes.slice(0, SHOWN_PER_LIST).map(wish => `<tr><td style="${row}">${link(`${block.list}#wish-${wish.id}`, wish.title, 'font-weight:bold')}</td><td align="right" style="${row};padding-left:12px;white-space:nowrap;color:${MUTED}">${xmlEscape(price(wish))}</td></tr>`),
      ...(block.wishes.length > SHOWN_PER_LIST ? [`<tr><td colspan="2" style="${row}">${link(block.list, words.more(block.wishes.length - SHOWN_PER_LIST))}</td></tr>`] : []),
    ])),
    ...(other.length ? [(added.length ? heading(words.noticesOther) : '<div style="height:16px"></div>') + table(other.map(one => `<tr><td style="${row}">${one.href ? link(one.href, one.line) : xmlEscape(one.line)}</td></tr>`))] : []),
  ].join('\n')

  const text = [
    ...added.map(block => [
      `${block.line}\n${block.list}`,
      ...block.wishes.slice(0, SHOWN_PER_LIST).map(wish => `- ${oneLine(wish.title)}${price(wish) ? ` (${price(wish)})` : ''}\n  ${block.list}#wish-${wish.id}`),
      ...(block.wishes.length > SHOWN_PER_LIST ? [`- ${words.more(block.wishes.length - SHOWN_PER_LIST)}`] : []),
    ].join('\n')),
    ...(other.length ? [[...(added.length ? [words.noticesOther] : []), ...other.map(one => `- ${one.line}${one.href ? `\n  ${one.href}` : ''}`)].join('\n')] : []),
  ].join('\n\n')

  return {
    subject,
    html: frame(locale, {
      subject,
      preview: lines.join(' '),
      body: `<p style="margin:0 0 8px">${xmlEscape(hello)}</p>\n<p style="margin:0">${words.noticesLead}</p>\n${html}`,
      why: words.noticesWhy,
      stop: words.noticesStop,
      unsubscribe: links.unsubscribe,
    }),
    text: `${hello}\n\n${words.noticesLead}\n\n${text}\n\n--\n${words.noticesWhy}\n${words.noticesStop}: ${links.unsubscribe}\n`,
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

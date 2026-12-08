import { xmlEscape } from './xml'

export type RssItem = {
  title: string
  link: string
  guid: string
  date: Date
  html?: string
  categories?: string[]
}

export type RssFeed = {
  title: string
  link: string
  description: string
  language: string
  self: string
  items: RssItem[]
}

export function rssXml(feed: RssFeed): string {
  const newest = feed.items.reduce<Date | null>((latest, item) => (!latest || item.date > latest ? item.date : latest), null)
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    `    <title>${xmlEscape(feed.title)}</title>`,
    `    <link>${xmlEscape(feed.link)}</link>`,
    `    <description>${xmlEscape(feed.description)}</description>`,
    `    <language>${xmlEscape(feed.language)}</language>`,
    `    <atom:link href="${xmlEscape(feed.self)}" rel="self" type="application/rss+xml"/>`,
    // Only what is in the feed says when it last changed, so two fetches of the same items are the same bytes.
    ...(newest ? [`    <lastBuildDate>${newest.toUTCString()}</lastBuildDate>`] : []),
    ...feed.items.flatMap(item => [
      '    <item>',
      `      <title>${xmlEscape(item.title)}</title>`,
      `      <link>${xmlEscape(item.link)}</link>`,
      `      <guid isPermaLink="false">${xmlEscape(item.guid)}</guid>`,
      `      <pubDate>${item.date.toUTCString()}</pubDate>`,
      ...(item.categories ?? []).map(category => `      <category>${xmlEscape(category)}</category>`),
      ...(item.html ? [`      <description>${xmlEscape(item.html)}</description>`] : []),
      '    </item>',
    ]),
    '  </channel>',
    '</rss>',
    '',
  ].join('\n')
}

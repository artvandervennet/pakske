import { xmlEscape } from './xml'

// An RSS 2.0 feed, written out by hand like the sitemap (seo.ts). A list's feed and the
// changelog's are both made here.

export type RssItem = {
  title: string
  /** The page that shows it, as a whole address. */
  link: string
  /** What tells a reader it has this item already. It stays the same when the item's text or the site's address changes. */
  guid: string
  date: Date
  /** The item's text as HTML. */
  html?: string
  categories?: string[]
}

export type RssFeed = {
  title: string
  /** The page the feed is of, as a whole address. */
  link: string
  description: string
  /** Such as "nl-BE". */
  language: string
  /** The feed's own address. */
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

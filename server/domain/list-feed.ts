import { and, eq } from 'drizzle-orm'
import { formatPrice, type Price } from '../../shared/utils/price'
import { rssXml } from '../../shared/utils/rss'
import { SITE_LANGUAGES, pathIn } from '../../shared/utils/seo'
import { xmlEscape } from '../../shared/utils/xml'
import type { Db } from '../db/client'
import { listSections, lists, listWishes, wishes } from '../db/schema'
import { inListOrder, onListNow } from './placement'
import { toPublicWish } from './public-wishes'
import type { AccountLocale } from './users'

// A list as a feed reader gets it: what a visitor who isn't logged in sees on the page, with when
// each wish came onto the list. Whoever fetches a feed is never logged in. This file reads the
// list, its groups and its wishes and nothing else, so the feed can't depend on what anyone gave.
// A test checks that.

export type ListFeed = {
  token: string
  title: string
  note: string | null
  /** The wishes on the list now, the one that came last first. */
  wishes: { id: number, title: string, description: string | null, urls: string[], image: string | null, price: Price | null, group: string | null, addedAt: Date }[]
}

/** The list's feed, or undefined for a deleted list, an address the list had before a new link, or one that matches nothing. */
export function getListFeed(db: Db, token: string): ListFeed | undefined {
  const list = db.select().from(lists).where(eq(lists.token, token)).get()
  if (!list || list.deletedAt !== null) return undefined
  const rows = inListOrder(db.select({ wish: wishes, group: listSections.title, addedAt: listWishes.addedAt }).from(listWishes)
    .innerJoin(wishes, eq(wishes.id, listWishes.wishId))
    .innerJoin(lists, eq(lists.id, listWishes.listId))
    .where(and(eq(listWishes.listId, list.id), onListNow))
    .$dynamic())
    .all()
  return {
    token: list.token,
    title: list.title,
    note: list.note,
    wishes: rows
      .map(({ wish, group, addedAt }) => {
        const { id, title, description, urls, image, price } = toPublicWish(wish)
        return { id, title, description, urls, image, price: price && { cents: price.cents, currency: price.currency }, group, addedAt }
      })
      .sort((a, b) => b.addedAt.getTime() - a.addedAt.getTime() || b.id - a.id),
  }
}

/** What the feed says of a list without a note of its own. */
const WISHES_ON: Record<AccountLocale, (title: string) => string> = {
  nl: title => `De wensen op “${title}”`,
  en: title => `The wishes on “${title}”`,
}

/** The feed as RSS, with whole addresses on `origin` and the list's page in the language asked for. */
export function listFeedXml(feed: ListFeed, origin: string, locale: AccountLocale): string {
  const language = SITE_LANGUAGES.find(one => one.code === locale)!
  const page = origin + pathIn(language.prefix, `/l/${feed.token}`)
  return rssXml({
    title: feed.title,
    link: page,
    description: feed.note?.trim() || WISHES_ON[locale](feed.title),
    language: language.language,
    self: `${page}/feed.xml`,
    items: feed.wishes.map(wish => ({
      title: wish.title,
      link: `${page}#wish-${wish.id}`,
      guid: `wish-${wish.id}`,
      date: wish.addedAt,
      categories: wish.group ? [wish.group] : [],
      html: [
        ...(wish.image ? [`<p><img src="${xmlEscape(origin + wish.image)}" alt=""></p>`] : []),
        ...(wish.description ? [`<p>${xmlEscape(wish.description).replace(/\r?\n/g, '<br>')}</p>`] : []),
        ...(wish.price ? [`<p>${xmlEscape(formatPrice(wish.price, locale))}</p>`] : []),
        ...wish.urls.map(url => `<p><a href="${xmlEscape(url)}">${xmlEscape(url)}</a></p>`),
      ].join(''),
    })),
  })
}

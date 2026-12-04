import { getListFeed, listFeedXml } from '../domain/list-feed'
import type { AccountLocale } from '../domain/users'
import { changelogFeedXml } from '../../shared/utils/changelog'

const RSS = 'application/rss+xml; charset=utf-8'

/**
 * A list's feed, at the list's address with /feed.xml behind it. A feed reader isn't logged in
 * and a login cookie that comes along is not read: the feed is what a visitor sees, for everyone.
 * Fetching it is not opening the list, so nothing is remembered. An address that opens no list
 * for a visitor has no feed either.
 */
export function listFeedRoute(locale: AccountLocale) {
  return defineEventHandler((event) => {
    const feed = getListFeed(useDb(), tokenParam(event))
    if (!feed) fail(404, 'not_found')
    setResponseHeader(event, 'Content-Type', RSS)
    return listFeedXml(feed, siteOrigin(event), locale)
  })
}

/** The changelog's feed: one item for every release. */
export function changelogFeedRoute(locale: AccountLocale) {
  return defineEventHandler(async (event) => {
    setResponseHeader(event, 'Content-Type', RSS)
    return changelogFeedXml(await useChangelog(), siteOrigin(event), locale)
  })
}

import { getListFeed, listFeedXml } from '../domain/list-feed'
import type { AccountLocale } from '../domain/users'
import { changelogFeedXml } from '../../shared/utils/changelog'

const RSS = 'application/rss+xml; charset=utf-8'

/** A login cookie that comes along is not read: the feed is what a visitor sees, for everyone. */
export function listFeedRoute(locale: AccountLocale) {
  return defineEventHandler((event) => {
    const feed = getListFeed(useDb(), tokenParam(event))
    if (!feed) fail(404, 'not_found')
    setResponseHeader(event, 'Content-Type', RSS)
    return listFeedXml(feed, siteOrigin(event), locale)
  })
}

export function changelogFeedRoute(locale: AccountLocale) {
  return defineEventHandler(async (event) => {
    setResponseHeader(event, 'Content-Type', RSS)
    return changelogFeedXml(await useChangelog(), siteOrigin(event), locale)
  })
}

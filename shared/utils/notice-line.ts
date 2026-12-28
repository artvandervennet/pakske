import type { NoticeView } from '../schemas/list'
import { dayOf, shortDay } from './day'
import type { Translate } from './wish-line'

export function noticeLine(notice: NoticeView, t: Translate, locale: string): string {
  // The year is told from the notice's own day, so the words stay the same however late they are read.
  const day = notice.gift && shortDay(notice.gift.useBy, dayOf(new Date(notice.createdAt)), locale)
  if (notice.kind === 'wish_gone') {
    const owners = new Intl.ListFormat(locale).format(notice.owners ?? [])
    return t(owners ? 'notice.wish_gone' : 'notice.wishGoneNobody', { title: notice.title, list: notice.list ?? '', actor: owners })
  }
  return t(`notice.${notice.kind}`, { actor: notice.actor, title: notice.title, n: notice.more, ...(notice.wishes?.[0] && { wish: notice.wishes[0].title }), ...(day && { day }) }, notice.more)
}

/** The page a notice leads to, without the language in front of it. */
export function noticePath(notice: NoticeView): string | null {
  if (notice.gift) return `/received#gift-${notice.gift.id}`
  if (notice.invite) return `/j/${notice.invite}`
  if (notice.santa) return `/s/${notice.santa}`
  if (notice.token && (notice.kind === 'list_message' || notice.kind === 'message_answered')) return `/l/${notice.token}#messages`
  if (notice.token) return `/l/${notice.token}${notice.wishId === null ? '' : `#wish-${notice.wishId}`}`
  if (notice.kind === 'friend_accepted' || notice.kind === 'friend_link_used') return `/friends#friend-${notice.actorId}`
  return null
}

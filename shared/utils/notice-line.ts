import type { NoticeView } from '../schemas/list'
import type { Translate } from './wish-line'

export function noticeLine(notice: NoticeView, t: Translate): string {
  return t(`notice.${notice.kind}`, { actor: notice.actor, title: notice.title, n: notice.more, ...(notice.wishes?.[0] && { wish: notice.wishes[0].title }) }, notice.more)
}

/** The page a notice leads to, without the language in front of it. */
export function noticePath(notice: NoticeView): string | null {
  if (notice.invite) return `/j/${notice.invite}`
  if (notice.santa) return `/s/${notice.santa}`
  if (notice.token && (notice.kind === 'list_message' || notice.kind === 'message_answered')) return `/l/${notice.token}#messages`
  if (notice.token) return `/l/${notice.token}${notice.wishId === null ? '' : `#wish-${notice.wishId}`}`
  if (notice.kind === 'friend_accepted' || notice.kind === 'friend_link_used') return `/friends#friend-${notice.actorId}`
  return null
}

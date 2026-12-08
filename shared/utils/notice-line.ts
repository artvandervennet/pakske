import type { NoticeView } from '../schemas/list'
import type { Translate } from './wish-line'

export function noticeLine(notice: NoticeView, t: Translate): string {
  return t(`notice.${notice.kind}`, { actor: notice.actor, title: notice.title, n: notice.more }, notice.more)
}

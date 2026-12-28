import { ownersToBefriend } from '../../../domain/friends'
import { isFollowing } from '../../../domain/follows'
import { listIdeas } from '../../../domain/ideas'
import { getListView, oldLinkView } from '../../../domain/list-view'
import { coOwnersOf } from '../../../domain/lists'
import { threadsFor } from '../../../domain/messages'
import { deliverGifts } from '../../../domain/purchases'
import { drawnOwnersOf } from '../../../domain/santa'
import { findUserById } from '../../../domain/users'
import { rememberList } from '../../../domain/visits'

export default defineEventHandler(async (event) => {
  const token = tokenParam(event)
  const viewerId = await sessionUserId(event)
  const db = useDb()
  deliverGifts(db)
  const view = getListView(db, token, viewerId)
  if (!view) {
    const old = oldLinkView(db, token, viewerId)
    if (!old) fail(404, 'not_found')
    return old
  }

  if (viewerId === null) writeOpened(event, withOpened(readOpened(event), token))
  else {
    rememberList(db, viewerId, token)
    noticeConfirmation(event, viewerId)
  }
  // The viewer's own: an owner is never told that anyone follows.
  const following = viewerId !== null && !view.viewerOwnsList && !view.deleted && view.owners.length > 0 && mailSettings() ? isFollowing(db, viewerId, token) : undefined
  return {
    ...view,
    ownersToBefriend: viewerId === null ? [] : ownersToBefriend(db, viewerId, token),
    // Ids of people are for owners only: a visitor gets the owners' names in the view and no more.
    coOwners: viewerId !== null && view.viewerOwnsList && !view.deleted ? coOwnersOf(db, viewerId, token) : undefined,
    drewOwners: viewerId === null ? [] : drawnOwnersOf(db, viewerId, token),
    // Only ever the viewer's own. An owner's answer has no such field, whoever wrote what.
    ideas: viewerId !== null && !view.viewerOwnsList && !view.deleted ? listIdeas(db, viewerId, token) : undefined,
    following,
    followingWaits: following && viewerId !== null ? findUserById(db, viewerId)?.emailConfirmedAt === null : undefined,
    threads: viewerId === null ? [] : threadsFor(db, viewerId, token),
  }
})

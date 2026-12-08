import type { FriendsView } from '../../../shared/schemas/friends'
import { listFriends, listRequests } from '../../domain/friends'

export default defineEventHandler(async (event): Promise<FriendsView> => {
  const user = await requireUser(event)
  const db = useDb()
  return { friends: listFriends(db, user.id), requests: listRequests(db, user.id) }
})

import { listFriendsForList } from '../../../domain/friends'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  return { friends: domain(() => listFriendsForList(useDb(), user.id, token)) }
})

import { unfollowList } from '../../../domain/follows'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  unfollowList(useDb(), user.id, tokenParam(event))
  return sendNoContent(event)
})

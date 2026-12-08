import { removeFriend } from '../../domain/friends'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const friendId = idParam(event)
  domain(() => removeFriend(useDb(), user.id, friendId))
  return sendNoContent(event)
})

import { withdrawRequest } from '../../../../domain/friends'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = requestParam(event)
  domain(() => withdrawRequest(useDb(), user.id, id))
  return sendNoContent(event)
})

import { answerRequest } from '../../../../domain/friends'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = requestParam(event)
  domain(() => answerRequest(useDb(), user.id, id, false))
  return sendNoContent(event)
})

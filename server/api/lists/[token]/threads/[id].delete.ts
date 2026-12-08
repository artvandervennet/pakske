import { deleteThread } from '../../../../domain/messages'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const id = requestParam(event)
  domain(() => deleteThread(useDb(), user.id, token, id))
  return sendNoContent(event)
})

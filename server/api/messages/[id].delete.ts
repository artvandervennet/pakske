import { deleteMessage } from '../../domain/messages'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = requestParam(event)
  domain(() => deleteMessage(useDb(), user.id, id))
  return sendNoContent(event)
})

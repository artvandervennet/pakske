import { deleteReceived } from '../../domain/received'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = requestParam(event)
  domain(() => deleteReceived(useDb(), user.id, id))
  return sendNoContent(event)
})

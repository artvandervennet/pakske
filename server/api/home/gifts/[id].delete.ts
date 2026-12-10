import { deleteOwnGift } from '../../../domain/own-gifts'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = idParam(event)
  domain(() => deleteOwnGift(useDb(), user.id, id))
  return sendNoContent(event)
})

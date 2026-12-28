import { deleteOneReceived, deleteReceived } from '../../domain/received'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = requestParam(event)
  // `?one` is for a gift of several.
  const take = getQuery(event).one === undefined ? deleteReceived : deleteOneReceived
  domain(() => take(useDb(), user.id, id))
  return sendNoContent(event)
})

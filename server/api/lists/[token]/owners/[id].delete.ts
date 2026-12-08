import { removeOwner } from '../../../../domain/lists'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const ownerId = idParam(event)
  domain(() => removeOwner(useDb(), user.id, token, ownerId))
  return sendNoContent(event)
})

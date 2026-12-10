import { takeOffToFind } from '../../../../domain/to-find'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const personId = idParam(event)
  domain(() => takeOffToFind(useDb(), user.id, personId))
  return sendNoContent(event)
})

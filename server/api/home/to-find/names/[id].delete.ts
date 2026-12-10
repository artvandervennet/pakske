import { deleteToFindName } from '../../../../domain/to-find'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = idParam(event)
  domain(() => deleteToFindName(useDb(), user.id, id))
  return sendNoContent(event)
})

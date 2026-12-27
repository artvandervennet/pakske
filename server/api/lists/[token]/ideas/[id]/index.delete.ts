import { deleteIdea } from '../../../../../domain/ideas'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const id = idParam(event)
  const { unused } = domain(() => deleteIdea(useDb(), user.id, token, id))
  await removeUploads(unused)
  return sendNoContent(event)
})

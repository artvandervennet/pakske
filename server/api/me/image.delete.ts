import { setPicture } from '../../domain/users'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { unused } = domain(() => setPicture(useDb(), user.id, null))
  await removeUploads(unused)
  return sendNoContent(event)
})

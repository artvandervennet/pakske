import { setIdeaImage } from '../../../../../domain/ideas'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const id = idParam(event)
  const db = useDb()
  const { unused, coverOf } = domain(() => setIdeaImage(db, user.id, token, id, null))
  await removeUploads(unused)
  if (coverOf) await refreshIdeaLink(db, user.id, token, id, coverOf, { cover: true, price: false })
  return sendNoContent(event)
})

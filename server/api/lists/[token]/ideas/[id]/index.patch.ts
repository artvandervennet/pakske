import { ideaPatchInput } from '../../../../../../shared/schemas/input'
import { updateIdea } from '../../../../../domain/ideas'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const id = idParam(event)
  const input = await readInput(event, ideaPatchInput)
  const db = useDb()
  const { idea, unused, coverOf, priceOf } = domain(() => updateIdea(db, user.id, token, id, input))
  await removeUploads(unused)
  const link = coverOf ?? priceOf
  return (link && await refreshIdeaLink(db, user.id, token, id, link, { cover: coverOf !== null, price: priceOf !== null })) || idea
})

import { ideaInput } from '../../../../../shared/schemas/input'
import { addIdea } from '../../../../domain/ideas'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const input = await readInput(event, ideaInput)
  const db = useDb()
  const idea = domain(() => addIdea(db, user.id, token, input))
  setResponseStatus(event, 201)
  const first = idea.urls[0]
  return (first && await refreshIdeaLink(db, user.id, token, idea.id, first, { cover: true, price: true, ...(input.titleFromLink ? { title: true } : {}) })) || idea
})

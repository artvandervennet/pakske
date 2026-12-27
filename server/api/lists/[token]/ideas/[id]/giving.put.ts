import { ideaGivingInput } from '../../../../../../shared/schemas/input'
import { setIdeaGiving } from '../../../../../domain/ideas'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const id = idParam(event)
  const { giving } = await readInput(event, ideaGivingInput)
  domain(() => setIdeaGiving(useDb(), user.id, token, id, giving))
  return sendNoContent(event)
})

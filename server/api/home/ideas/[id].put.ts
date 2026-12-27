import { inHandInput } from '../../../../shared/schemas/input'
import { setIdeaInHand } from '../../../domain/ideas'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = idParam(event)
  const input = await readInput(event, inHandInput)
  domain(() => setIdeaInHand(useDb(), user.id, id, input.inHand))
  return sendNoContent(event)
})

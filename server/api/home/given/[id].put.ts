import { inHandInput } from '../../../../shared/schemas/input'
import { setInHand } from '../../../domain/purchases'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = idParam(event)
  const input = await readInput(event, inHandInput)
  domain(() => setInHand(useDb(), id, user.id, input.inHand))
  return sendNoContent(event)
})

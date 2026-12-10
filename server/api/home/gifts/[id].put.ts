import { inHandInput } from '../../../../shared/schemas/input'
import { setOwnGiftInHand } from '../../../domain/own-gifts'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = idParam(event)
  const input = await readInput(event, inHandInput)
  domain(() => setOwnGiftInHand(useDb(), user.id, id, input.inHand))
  return sendNoContent(event)
})

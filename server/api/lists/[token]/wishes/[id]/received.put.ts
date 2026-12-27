import { receivedCountInput } from '../../../../../../shared/schemas/input'
import { markReceived } from '../../../../../domain/purchases'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const id = idParam(event)
  const input = await readInput(event, receivedCountInput)
  domain(() => markReceived(useDb(), token, id, user.id, input.quantity))
  return sendNoContent(event)
})

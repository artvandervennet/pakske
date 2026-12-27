import { receivedInput } from '../../../shared/schemas/input'
import { addReceived } from '../../domain/received'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const input = await readInput(event, receivedInput)
  const gift = domain(() => addReceived(useDb(), user.id, input))
  setResponseStatus(event, 201)
  return gift
})

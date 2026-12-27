import { receivedPatchInput } from '../../../shared/schemas/input'
import { changeReceived } from '../../domain/received'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = requestParam(event)
  const input = await readInput(event, receivedPatchInput)
  domain(() => changeReceived(useDb(), user.id, id, input))
  return sendNoContent(event)
})

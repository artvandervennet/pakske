import { messageEditInput } from '../../../shared/schemas/input'
import { editMessage } from '../../domain/messages'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = requestParam(event)
  const { body } = await readInput(event, messageEditInput)
  domain(() => editMessage(useDb(), user.id, id, body))
  return sendNoContent(event)
})

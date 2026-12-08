import { deleteInput } from '../../../../../../shared/schemas/input'
import { deleteWish } from '../../../../../domain/wishes'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const id = idParam(event)
  const options = await readInput(event, deleteInput)
  domain(() => deleteWish(useDb(), user.id, token, id, options))
  return sendNoContent(event)
})

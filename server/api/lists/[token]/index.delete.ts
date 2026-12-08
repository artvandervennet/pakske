import { deleteInput } from '../../../../shared/schemas/input'
import { deleteList } from '../../../domain/lists'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const options = await readInput(event, deleteInput)
  domain(() => deleteList(useDb(), user.id, token, options))
  return sendNoContent(event)
})

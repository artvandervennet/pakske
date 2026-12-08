import { listOrderInput } from '../../../../shared/schemas/input'
import { reorderWishes } from '../../../domain/wishes'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const layout = await readInput(event, listOrderInput)
  domain(() => reorderWishes(useDb(), user.id, token, layout))
  return sendNoContent(event)
})

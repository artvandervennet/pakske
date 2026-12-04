import { listOrderInput } from '../../../../shared/schemas/input'
import { reorderWishes } from '../../../domain/wishes'

// The list's order, from an owner's edit mode: the wishes without a group, then each group with
// its wishes. Always 204 for a list of yours: ids that aren't on it are ignored, and wishes and
// groups left out keep their order after the ones given.
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const layout = await readInput(event, listOrderInput)
  domain(() => reorderWishes(useDb(), user.id, token, layout))
  return sendNoContent(event)
})

import { shownListsInput } from '../../../../shared/schemas/input'
import { setShownLists } from '../../../domain/friends'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const friendId = idParam(event)
  const input = await readInput(event, shownListsInput)
  domain(() => setShownLists(useDb(), user.id, friendId, input.lists))
  return sendNoContent(event)
})

import { listsShownInput } from '../../../../../../shared/schemas/input'
import { showLists } from '../../../../../domain/sharing'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const id = idParam(event)
  const { shown } = await readInput(event, listsShownInput)
  domain(() => showLists(useDb(), user.id, token, id, shown))
  return sendNoContent(event)
})

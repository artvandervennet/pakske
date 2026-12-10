import { toFindNameInput } from '../../../../../shared/schemas/input'
import { addToFindName } from '../../../../domain/to-find'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { name } = await readInput(event, toFindNameInput)
  const added = domain(() => addToFindName(useDb(), user.id, name))
  setResponseStatus(event, 201)
  return added
})

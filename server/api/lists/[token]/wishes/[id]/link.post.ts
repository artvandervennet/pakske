import { linkInput } from '../../../../../../shared/schemas/input'
import { linkWish } from '../../../../../domain/sharing'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const id = idParam(event)
  const { target, hidden } = await readInput(event, linkInput)
  const landed = domain(() => linkWish(useDb(), user.id, token, id, target, { hidden }))
  setResponseStatus(event, 201)
  return landed
})

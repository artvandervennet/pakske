import { placeInput } from '../../../../../shared/schemas/input'
import { placeWishes } from '../../../../domain/sharing'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const { target, wishIds, shown } = await readInput(event, placeInput)
  const landed = domain(() => placeWishes(useDb(), user.id, token, wishIds, target, shown))
  setResponseStatus(event, 201)
  return landed
})

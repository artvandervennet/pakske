import { ownGiftInput } from '../../../../shared/schemas/input'
import { addOwnGift } from '../../../domain/own-gifts'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const input = await readInput(event, ownGiftInput)
  const gift = domain(() => addOwnGift(useDb(), user.id, input))
  setResponseStatus(event, 201)
  return gift
})

import { wishesDeleteInput } from '../../../../../shared/schemas/input'
import { deleteWishes } from '../../../../domain/wishes'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const { wishIds, ...options } = await readInput(event, wishesDeleteInput)
  domain(() => deleteWishes(useDb(), user.id, token, wishIds, options))
  return sendNoContent(event)
})

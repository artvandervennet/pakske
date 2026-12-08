import { santaListInput } from '../../../../shared/schemas/input'
import { setGroupList } from '../../../domain/santa'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const input = await readInput(event, santaListInput)
  domain(() => setGroupList(useDb(), user.id, token, input.list))
  return sendNoContent(event)
})

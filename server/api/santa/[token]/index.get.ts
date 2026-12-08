import { getGroup } from '../../../domain/santa'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const group = getGroup(useDb(), user.id, token)
  if (!group) fail(404, 'not_found')
  return group
})

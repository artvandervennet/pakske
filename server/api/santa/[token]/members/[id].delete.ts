import { removeMember } from '../../../../domain/santa'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const memberId = idParam(event)
  domain(() => removeMember(useDb(), user.id, token, memberId))
  return sendNoContent(event)
})

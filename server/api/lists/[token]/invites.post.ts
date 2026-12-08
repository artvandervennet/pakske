import { inviteInput } from '../../../../shared/schemas/input'
import { createInvite, sendInvite } from '../../../domain/invites'

const HOUR = 60 * 60 * 1000

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const input = await readInput(event, inviteInput)
  setResponseStatus(event, 201)
  if (!input.friends) return domain(() => createInvite(useDb(), user.id, token, input))
  const key = `send:${user.id}`
  if (isLimited(key, 60)) fail(429, 'rate_limited')
  const sent = domain(() => sendInvite(useDb(), user.id, token, input, input.friends!))
  countHit(key, HOUR)
  return sent
})

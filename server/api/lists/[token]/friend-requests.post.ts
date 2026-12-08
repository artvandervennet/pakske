import { friendRequestInput } from '../../../../shared/schemas/input'
import { askFriend } from '../../../domain/friends'

const HOUR = 60 * 60 * 1000

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const key = `friend-request:${user.id}`
  if (isLimited(key, 20)) fail(429, 'rate_limited')
  const input = await readInput(event, friendRequestInput)
  countHit(key, HOUR)
  return { state: domain(() => askFriend(useDb(), user.id, token, input.owner)) }
})

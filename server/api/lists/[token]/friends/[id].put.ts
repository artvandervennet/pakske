import { listFriendInput } from '../../../../../shared/schemas/input'
import { setShownToOne } from '../../../../domain/friends'
import { sendInvite } from '../../../../domain/invites'

const HOUR = 60 * 60 * 1000

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const friendId = idParam(event)
  const input = await readInput(event, listFriendInput)
  const db = useDb()
  if ('shown' in input) domain(() => setShownToOne(db, user.id, token, friendId, input.shown))
  else {
    const key = `send:${user.id}`
    if (isLimited(key, 60)) fail(429, 'rate_limited')
    domain(() => sendInvite(db, user.id, token, { kind: 'list' }, [friendId]))
    countHit(key, HOUR)
  }
  return sendNoContent(event)
})

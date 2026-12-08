import { countFreshRequests } from '../../domain/friends'
import { countUnseen } from '../../domain/notices'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const db = useDb()
  return { unseen: countUnseen(db, user.id) + countFreshRequests(db, user.id) }
})

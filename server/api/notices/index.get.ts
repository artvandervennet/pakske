import { listRequests } from '../../domain/friends'
import { listNotices } from '../../domain/notices'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const db = useDb()
  return { notices: listNotices(db, user.id), requests: listRequests(db, user.id).incoming }
})

import { unfollowChangelog } from '../../domain/changelog-mail'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  unfollowChangelog(useDb(), user.id)
  return sendNoContent(event)
})

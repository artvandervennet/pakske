import { findUserById } from '../../domain/users'

export default defineEventHandler(async (event) => {
  const releases = await useChangelog()
  const mails = mailSettings() !== null
  const viewerId = mails ? await sessionUserId(event) : null
  const user = viewerId === null ? undefined : findUserById(useDb(), viewerId)
  if (!user) return { releases, mails }
  noticeConfirmation(event, user.id)
  const following = user.changelogMailedTo !== null
  return { releases, mails, following, followingWaits: following && user.emailConfirmedAt === null }
})

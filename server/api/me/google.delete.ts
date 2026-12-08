import { unlinkGoogle } from '../../domain/accounts'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const refreshToken = await firebaseRefreshToken(event)
  await domainAsync(() => unlinkGoogle(useDb(), useIdentity(), user.id, refreshToken))
  return sendNoContent(event)
})

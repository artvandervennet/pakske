import { knownSignInMethods, signInMethods } from '../../domain/accounts'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const refreshToken = await firebaseRefreshToken(event)
  const account = user.firebaseUid && refreshToken
    ? await signInMethods(useDb(), useIdentity(), user, refreshToken)
    : { email: user.email, ...knownSignInMethods(user) }
  return {
    id: user.id,
    displayName: user.displayName,
    picture: user.imageFile ? `/uploads/${user.imageFile}` : null,
    anonymousDefault: user.anonymousDefault,
    currency: user.currency,
    ...account,
  }
})

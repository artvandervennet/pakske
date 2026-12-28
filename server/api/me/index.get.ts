import { knownSignInMethods, signInMethods } from '../../domain/accounts'
import { followedLists } from '../../domain/follows'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const refreshToken = await firebaseRefreshToken(event)
  const account = user.firebaseUid && refreshToken
    ? await signInMethods(useDb(), useIdentity(), user, refreshToken)
    : { email: user.email, confirmed: user.emailConfirmedAt !== null, ...knownSignInMethods(user) }
  return {
    id: user.id,
    displayName: user.displayName,
    picture: user.imageFile ? `/uploads/${user.imageFile}` : null,
    anonymousDefault: user.anonymousDefault,
    currency: user.currency,
    ...account,
    holidayMail: user.holidayMail !== 'off',
    holidayMailWaits: user.holidayMail === 'on' && !account.confirmed,
    noticeMail: user.noticeMail,
    changelogMail: user.changelogMailedTo !== null,
    follows: followedLists(useDb(), user.id).map(({ token, title, owners }) => ({ token, title, owners })),
  }
})

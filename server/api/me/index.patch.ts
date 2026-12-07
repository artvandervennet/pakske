import { profileInput } from '../../../shared/schemas/input'
import { renameAtFirebase } from '../../domain/accounts'
import { updateProfile } from '../../domain/users'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const input = await readInput(event, profileInput)
  const updated = domain(() => updateProfile(useDb(), user.id, input))
  // Firebase's mails greet the person by name.
  const refreshToken = input.displayName === undefined ? undefined : await firebaseRefreshToken(event)
  if (refreshToken) await renameAtFirebase(useIdentity(), refreshToken, updated.displayName)
  // The header shows the name from the session, a tick starts from its "anoniem geven", and a
  // price is shown in its currency.
  await setUserSession(event, { user: sessionUserOf(updated) })
  return { displayName: updated.displayName, anonymousDefault: updated.anonymousDefault, currency: updated.currency }
})

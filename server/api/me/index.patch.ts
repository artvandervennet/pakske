import { profileInput } from '../../../shared/schemas/input'
import { renameAtFirebase } from '../../domain/accounts'
import { updateProfile } from '../../domain/users'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const input = await readInput(event, profileInput)
  const updated = domain(() => updateProfile(useDb(), user.id, input))
  const refreshToken = input.displayName === undefined ? undefined : await firebaseRefreshToken(event)
  if (refreshToken) await renameAtFirebase(useIdentity(), refreshToken, updated.displayName)
  await setUserSession(event, { user: sessionUserOf(updated) })
  const confirmed = (input.holidayMail || input.noticeMail) && mailSettings() ? await askToConfirm(event, updated, updated.locale) : undefined
  return { displayName: updated.displayName, anonymousDefault: updated.anonymousDefault, currency: updated.currency, ...(confirmed === undefined ? {} : { confirmed }) }
})

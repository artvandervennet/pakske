import { followInput } from '../../../shared/schemas/input'
import { followChangelog } from '../../domain/changelog-mail'
import { setLocale } from '../../domain/users'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  if (!mailSettings()) fail(404, 'not_found')
  const { locale } = await readInput(event, followInput)
  const db = useDb()
  followChangelog(db, user.id, await useChangelog())
  setLocale(db, user.id, locale)
  return { confirmed: await askToConfirm(event, user, locale) }
})

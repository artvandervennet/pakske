import { followInput } from '../../../../shared/schemas/input'
import { followList } from '../../../domain/follows'
import { setLocale } from '../../../domain/users'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  if (!mailSettings()) fail(404, 'not_found')
  const { locale } = await readInput(event, followInput)
  const db = useDb()
  domain(() => followList(db, user.id, token))
  setLocale(db, user.id, locale)
  return { confirmed: await askToConfirm(event, user, locale) }
})

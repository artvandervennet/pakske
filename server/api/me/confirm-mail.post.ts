import { passwordMailInput } from '../../../shared/schemas/input'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { locale } = await readInput(event, passwordMailInput)
  return { confirmed: await askToConfirm(event, user, locale) }
})

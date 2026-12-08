import { listGroups } from '../../domain/santa'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  return listGroups(useDb(), user.id)
})

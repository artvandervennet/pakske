import { giverNames } from '../../domain/friends'

export default defineEventHandler(async (event): Promise<string[]> => {
  const user = await requireUser(event)
  return giverNames(useDb(), user.id)
})

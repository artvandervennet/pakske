import { importInput } from '../../../../../shared/schemas/input'
import { addWishes } from '../../../../domain/wishes'

const WINDOW = 10 * 60 * 1000

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const { items } = await readInput(event, importInput)
  const key = `import-add:${user.id}`
  if (isLimited(key, 10)) fail(429, 'rate_limited')
  countHit(key, WINDOW)
  const db = useDb()
  const added = domain(() => addWishes(db, user.id, token, items))
  await coverImported(db, user.id, token, added.map((wish, at) => ({ wishId: wish.id, url: items[at]!.url, image: items[at]!.image })))
  setResponseStatus(event, 201)
  return { added: added.length }
})

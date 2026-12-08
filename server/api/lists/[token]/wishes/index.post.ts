import { wishInput } from '../../../../../shared/schemas/input'
import { addWish } from '../../../../domain/wishes'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const { section, ...input } = await readInput(event, wishInput)
  const db = useDb()
  const wish = domain(() => addWish(db, user.id, token, input, section))
  setResponseStatus(event, 201)
  const first = wish.urls[0]
  return (first && await refreshLink(db, user.id, token, wish.id, first, { cover: true, price: true, ...(input.titleFromLink ? { title: true } : {}) })) || wish
})

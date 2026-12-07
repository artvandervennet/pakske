import { wishInput } from '../../../../../shared/schemas/input'
import { addWish } from '../../../../domain/wishes'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const { section, ...input } = await readInput(event, wishInput)
  const db = useDb()
  const wish = domain(() => addWish(db, user.id, token, input, section))
  setResponseStatus(event, 201)
  // A wish that starts with a link gets that link's cover as its picture and its price, when the
  // shop has them, and one added as a link alone gets the name the page has for its product.
  const first = wish.urls[0]
  return (first && await refreshLink(db, user.id, token, wish.id, first, { cover: true, price: true, ...(input.titleFromLink ? { title: true } : {}) })) || wish
})

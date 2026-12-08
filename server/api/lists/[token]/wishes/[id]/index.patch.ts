import { wishPatchInput } from '../../../../../../shared/schemas/input'
import { updateWish } from '../../../../../domain/wishes'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const id = idParam(event)
  const input = await readInput(event, wishPatchInput)
  const db = useDb()
  const { wish, unused, coverOf, priceOf } = domain(() => updateWish(db, user.id, token, id, input))
  // The change is saved. Failing to clean up a cover it dropped must not undo that.
  await removeUploads(unused)
  // The fetch happens after the change was saved, and whatever it does the wish is returned.
  const link = coverOf ?? priceOf
  return (link && await refreshLink(db, user.id, token, id, link, { cover: coverOf !== null, price: priceOf !== null })) || wish
})

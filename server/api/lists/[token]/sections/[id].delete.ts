import { sectionDeleteInput } from '../../../../../shared/schemas/input'
import { deleteSection } from '../../../../domain/sections'

// Deletes a group and keeps its wishes, last among the wishes without a group; with `withWishes`
// its wishes come off the list too, the way a delete from edit mode takes them off. Always 204
// for a group of a list of yours, whatever buyers did.
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const sectionId = idParam(event)
  const options = await readInput(event, sectionDeleteInput)
  domain(() => deleteSection(useDb(), user.id, token, sectionId, options))
  return sendNoContent(event)
})

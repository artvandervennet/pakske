import { sectionDeleteInput } from '../../../../../shared/schemas/input'
import { deleteSection } from '../../../../domain/sections'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const sectionId = idParam(event)
  const options = await readInput(event, sectionDeleteInput)
  domain(() => deleteSection(useDb(), user.id, token, sectionId, options))
  return sendNoContent(event)
})

import { sectionPatchInput } from '../../../../../shared/schemas/input'
import { updateSection } from '../../../../domain/sections'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const sectionId = idParam(event)
  const change = await readInput(event, sectionPatchInput)
  return domain(() => updateSection(useDb(), user.id, token, sectionId, change))
})

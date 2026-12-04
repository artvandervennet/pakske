import { sectionPatchInput } from '../../../../../shared/schemas/input'
import { updateSection } from '../../../../domain/sections'

// Renames a group, or folds or opens it for everyone who opens the list. A group of another list
// is "not found", like a list that isn't the person's.
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const sectionId = idParam(event)
  const change = await readInput(event, sectionPatchInput)
  return domain(() => updateSection(useDb(), user.id, token, sectionId, change))
})

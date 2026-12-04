import { deleteSection } from '../../../../domain/sections'

// Deletes a group and keeps its wishes, last among the wishes without a group.
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const sectionId = idParam(event)
  domain(() => deleteSection(useDb(), user.id, token, sectionId))
  return sendNoContent(event)
})

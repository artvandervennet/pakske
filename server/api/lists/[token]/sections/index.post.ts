import { sectionInput } from '../../../../../shared/schemas/input'
import { addSection } from '../../../../domain/sections'

// A new group of wishes on a list of the person's own, below the others.
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const input = await readInput(event, sectionInput)
  const section = domain(() => addSection(useDb(), user.id, token, input))
  setResponseStatus(event, 201)
  return section
})

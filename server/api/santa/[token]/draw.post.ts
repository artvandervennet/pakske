import { drawNames } from '../../../domain/santa'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  // No await between here and the end of drawNames, so a second press can't draw again.
  domain(() => drawNames(useDb(), user.id, token))
  return sendNoContent(event)
})

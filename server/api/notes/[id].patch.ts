import { noteInput } from '../../../shared/schemas/input'
import { editNote } from '../../domain/notes'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = String(getRouterParam(event, 'id'))
  const { body } = await readInput(event, noteInput)
  domain(() => editNote(useDb(), id, user.id, body))
  return sendNoContent(event)
})

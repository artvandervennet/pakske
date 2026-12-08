import { dismissNotice } from '../../domain/undo'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = String(getRouterParam(event, 'id'))
  const { unused } = domain(() => dismissNotice(useDb(), user.id, id))
  await removeUploads(unused)
  return sendNoContent(event)
})

import { noticeIdsInput } from '../../../shared/schemas/input'
import { dismissNotices } from '../../domain/undo'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { ids } = await readInput(event, noticeIdsInput)
  const { unused } = domain(() => dismissNotices(useDb(), user.id, ids))
  await removeUploads(unused)
  return sendNoContent(event)
})

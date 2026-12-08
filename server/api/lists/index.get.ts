import type { ListsView } from '../../../shared/schemas/list'
import { listOwnedLists } from '../../domain/lists'
import { describeLists, listOthersLists } from '../../domain/visits'

export default defineEventHandler(async (event): Promise<ListsView> => {
  const userId = await sessionUserId(event)
  const db = useDb()
  if (userId === null) return { owned: [], opened: describeLists(db, readOpened(event)) }
  return { owned: listOwnedLists(db, userId), opened: listOthersLists(db, userId) }
})

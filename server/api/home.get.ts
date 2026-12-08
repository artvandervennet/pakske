import { HOME_LISTS, type HomeView } from '../../shared/schemas/list'
import { listOwnedLists } from '../domain/lists'
import { listGiven } from '../domain/purchases'
import { listGroups } from '../domain/santa'
import { describeLists, listOthersLists } from '../domain/visits'

export default defineEventHandler(async (event): Promise<HomeView> => {
  const userId = await sessionUserId(event)
  const db = useDb()
  const owned = userId === null ? [] : listOwnedLists(db, userId)
  const opened = userId === null ? describeLists(db, readOpened(event)) : listOthersLists(db, userId)
  return {
    owned: owned.slice(0, HOME_LISTS),
    ownedTotal: owned.length,
    opened: opened.slice(0, HOME_LISTS),
    openedTotal: opened.length,
    given: userId === null ? [] : listGiven(db, userId),
    santa: userId === null ? [] : listGroups(db, userId),
  }
})

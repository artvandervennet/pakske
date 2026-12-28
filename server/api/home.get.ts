import { HOME_LISTS, type HomeView } from '../../shared/schemas/list'
import { dayOf } from '../../shared/utils/day'
import { nextDeadlines } from '../../shared/utils/deadlines'
import { withOwnGifts } from '../../shared/utils/giving'
import { withIdeas } from '../domain/ideas'
import { listOwnedLists } from '../domain/lists'
import { listOwnGifts } from '../domain/own-gifts'
import { deliverGifts, listGivenTo } from '../domain/purchases'
import { listReceived } from '../domain/received'
import { listGroups } from '../domain/santa'
import { listToFind } from '../domain/to-find'
import { describeLists, listOthersLists } from '../domain/visits'

export default defineEventHandler(async (event): Promise<HomeView> => {
  const userId = await sessionUserId(event)
  const db = useDb()
  if (userId !== null) {
    deliverGifts(db)
    noticeConfirmation(event, userId)
  }
  const owned = userId === null ? [] : listOwnedLists(db, userId)
  const opened = userId === null ? describeLists(db, readOpened(event)) : listOthersLists(db, userId)
  // The accounts each group is for stay here: the page gets the names.
  const givenTo = userId === null ? [] : withIdeas(db, userId, listGivenTo(db, userId))
  const gifts = userId === null ? [] : listOwnGifts(db, userId)
  return {
    owned: owned.slice(0, HOME_LISTS),
    ownedTotal: owned.length,
    opened: opened.slice(0, HOME_LISTS),
    openedTotal: opened.length,
    given: withOwnGifts(givenTo.map(({ names, wishes, ideas }) => ({ names, wishes, ideas })), gifts),
    toFind: userId === null ? { people: [], skipped: [] } : listToFind(db, userId, givenTo, gifts),
    deadlines: userId === null ? [] : nextDeadlines(listReceived(db, userId), dayOf(new Date())),
    santa: userId === null ? [] : listGroups(db, userId),
  }
})

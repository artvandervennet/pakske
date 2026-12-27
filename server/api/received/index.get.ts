import type { ReceivedView } from '../../../shared/schemas/list'
import { listFriends } from '../../domain/friends'
import { deliverGifts } from '../../domain/purchases'
import { listReceived, receivedNames } from '../../domain/received'

export default defineEventHandler(async (event): Promise<ReceivedView> => {
  const user = await requireUser(event)
  const db = useDb()
  deliverGifts(db)
  const names = new Set([...listFriends(db, user.id).map(friend => friend.name), ...receivedNames(db, user.id)])
  return { gifts: listReceived(db, user.id), names: [...names].sort((a, b) => a.localeCompare(b)) }
})

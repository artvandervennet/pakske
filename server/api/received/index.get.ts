import type { ReceivedView } from '../../../shared/schemas/list'
import { giverNames } from '../../domain/friends'
import { deliverGifts } from '../../domain/purchases'
import { listReceived } from '../../domain/received'

export default defineEventHandler(async (event): Promise<ReceivedView> => {
  const user = await requireUser(event)
  const db = useDb()
  deliverGifts(db)
  return { gifts: listReceived(db, user.id), names: giverNames(db, user.id) }
})

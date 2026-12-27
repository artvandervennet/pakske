import { exportAccount } from '../../domain/export'
import { deliverGifts } from '../../domain/purchases'

const WINDOW = 60 * 60 * 1000

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const key = `export:${user.id}`
  if (isLimited(key, 10)) fail(429, 'rate_limited')
  countHit(key, WINDOW)

  deliverGifts(useDb())
  const copy = domain(() => exportAccount(useDb(), user.id))
  setResponseHeader(event, 'Content-Type', 'application/json; charset=utf-8')
  setResponseHeader(event, 'Content-Disposition', 'attachment; filename="pakske.json"')
  return JSON.stringify(copy, null, 2)
})

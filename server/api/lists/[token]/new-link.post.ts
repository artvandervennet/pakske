import { relinkList } from '../../../domain/lists'

const HOUR = 60 * 60 * 1000

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const key = `relink:${user.id}`
  if (isLimited(key, 10)) fail(429, 'rate_limited')
  const list = domain(() => relinkList(useDb(), user.id, token))
  countHit(key, HOUR)
  return list
})

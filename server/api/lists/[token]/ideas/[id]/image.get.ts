import { ideaPicture } from '../../../../../domain/ideas'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const id = idParam(event)
  const name = domain(() => ideaPicture(useDb(), user.id, token, id))
  // `no-store` stays as the security middleware set it: on a shared browser the next person who
  // logs in must not find the photo in its cache.
  return sendUpload(event, name)
})

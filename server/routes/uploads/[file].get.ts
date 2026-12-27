import { isIdeaPicture } from '../../domain/ideas'

// `private`: a cache in between (a proxy, a tunnel's edge) would go on handing out a picture after it was deleted here.
export default defineEventHandler(async (event) => {
  const name = String(getRouterParam(event, 'file'))
  // The photo of an idea is its writer's alone, and has its own address that asks who is there.
  if (!UPLOAD_NAME.test(name) || isIdeaPicture(useDb(), name)) fail(404, 'not_found')
  return sendUpload(event, name, 'private, max-age=31536000, immutable')
})

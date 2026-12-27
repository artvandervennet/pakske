import { setIdeaImage } from '../../../../../domain/ideas'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const token = tokenParam(event)
  const id = idParam(event)

  const parts = await readMultipartFormData(event)
  const file = parts?.find(part => part.name === 'image')
  if (!file || file.data.length === 0) fail(422, 'invalid_image')
  if (file.data.length > UPLOAD_MAX_BYTES) fail(413, 'too_large')
  const ext = sniffImage(file.data)
  if (!ext) fail(422, 'invalid_image')

  const name = await saveUpload(file.data, ext)
  let saved: ReturnType<typeof setIdeaImage>
  try {
    saved = domain(() => setIdeaImage(useDb(), user.id, token, id, name))
  }
  catch (error) {
    await removeUpload(name)
    throw error
  }
  // The row points at the new file now. Failing to clean up the old one must not undo that.
  await removeUploads(saved.unused)
  return { image: saved.idea.image }
})

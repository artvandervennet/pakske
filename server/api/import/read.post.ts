import { importReadInput } from '../../../shared/schemas/input'

const WINDOW = 10 * 60 * 1000
const reading = new Set<number>()

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { text } = await readInput(event, importReadInput)
  if (linksIn(text).length === 0) return readImport(text)
  const key = `import:${user.id}`
  if (reading.has(user.id) || isLimited(key, 5)) fail(429, 'rate_limited')
  countHit(key, WINDOW)
  reading.add(user.id)
  try {
    return await readImport(text)
  }
  finally {
    reading.delete(user.id)
  }
})

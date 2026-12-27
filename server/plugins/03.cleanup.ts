import { deliverGifts } from '../domain/purchases'
import { picturesInUse, purge } from '../domain/purge'

const DAY = 24 * 60 * 60 * 1000

// Every minute for the counters: the privacy page says an hour at most, and the longest window is an hour.
export default defineNitroPlugin((nitro) => {
  const daily = async () => {
    try {
      const db = useDb()
      // Before the purge, which erases a tick together with its wish.
      deliverGifts(db)
      await removeUploads(purge(db).unused)
      await sweepUploads(picturesInUse(db))
    }
    catch (error) {
      // The message only: an error object can carry the rows it was about.
      console.error('[pakske] cleanup failed:', error instanceof Error ? error.message : 'unknown error')
    }
  }
  // Not at the very start: a restart loop must not run it over and over.
  const first = setTimeout(daily, 60 * 1000)
  const every = setInterval(daily, DAY)
  const counters = setInterval(() => sweepHits(), 60 * 1000)
  for (const timer of [first, every, counters]) timer.unref()
  nitro.hooks.hook('close', () => {
    clearTimeout(first)
    clearInterval(every)
    clearInterval(counters)
  })
})

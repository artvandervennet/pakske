import { tellFollowers } from '../domain/follows'
import { remindOfGifts } from '../domain/gift-reminders'
import { tellBuyers } from '../domain/gone-wishes'

const QUARTER = 15 * 60 * 1000

// The notices about new wishes on followed lists, about ticked wishes that were removed and about
// gifts to use soon, and then the mails:
// the evening's holds those notices. A site without mail settings makes the notices all the same.
export default defineNitroPlugin((nitro) => {
  const settings = mailSettings()
  const { appSecret, public: { operator } } = useRuntimeConfig()
  const mailer = settings && resendMailer({ ...settings, replyTo: operator.email || undefined })
  const refused = new Set<string>()
  let busy = false
  const attempt = async (what: string, work: () => unknown) => {
    try {
      await work()
    }
    catch (error) {
      console.error(`[pakske] ${what} failed:`, error instanceof Error ? error.message : 'unknown error')
    }
  }
  const run = async () => {
    if (busy) return
    busy = true
    await attempt('notices about new wishes', () => tellFollowers(useDb()))
    await attempt('notices about removed wishes', () => tellBuyers(useDb()))
    await attempt('reminders of gifts', () => remindOfGifts(useDb()))
    if (settings && mailer) await attempt('mails', async () => sendDueMails(useDb(), mailer, { site: settings.site, secret: String(appSecret), releases: await useChangelog() }, refused))
    busy = false
  }
  // Not at the very start, as in 03.cleanup.ts. What went out is in the database, so a restart sends nothing twice.
  const first = setTimeout(run, 2 * 60 * 1000)
  const every = setInterval(run, QUARTER)
  for (const timer of [first, every]) timer.unref()
  nitro.hooks.hook('close', () => {
    clearTimeout(first)
    clearInterval(every)
  })
})

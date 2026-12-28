const QUARTER = 15 * 60 * 1000

export default defineNitroPlugin((nitro) => {
  const settings = mailSettings()
  if (!settings) return
  const { appSecret, public: { operator } } = useRuntimeConfig()
  const mailer = resendMailer({ ...settings, replyTo: operator.email || undefined })
  const refused = new Set<string>()
  let busy = false
  const run = async () => {
    if (busy) return
    busy = true
    try {
      await sendDueMails(useDb(), mailer, { site: settings.site, secret: String(appSecret), releases: await useChangelog() }, refused)
    }
    catch (error) {
      console.error('[pakske] mails failed:', error instanceof Error ? error.message : 'unknown error')
    }
    finally {
      busy = false
    }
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

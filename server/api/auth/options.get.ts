export default defineEventHandler(() => {
  const config = useRuntimeConfig()
  const google = config.oauth?.google
  return { google: Boolean(google?.clientId && google?.clientSecret && config.firebase.apiKey), mails: mailSettings() !== null }
})

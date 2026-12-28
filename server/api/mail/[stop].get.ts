import { mailStopUser } from '../../domain/mail-stop'

/** What an unsubscribe link is for. Only the button on its page, or the mail program's own, stops anything. */
export default defineEventHandler((event) => {
  const stop = readMailToken(String(getRouterParam(event, 'stop')), mailSecret())
  if (!stop || !mailStopUser(useDb(), stop)) fail(404, 'not_found')
  return { kind: stop.kind }
})

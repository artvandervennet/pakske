import { stopMails } from '../../domain/mail-stop'

// No login and no check of where it comes from: a mail program posts here itself (RFC 8058),
// and the signature in the address is what gives the right to.
export default defineEventHandler((event) => {
  const stop = readMailToken(String(getRouterParam(event, 'stop')), mailSecret())
  if (!stop || !stopMails(useDb(), stop)) fail(404, 'not_found')
  setResponseHeader(event, 'Content-Type', 'text/plain')
  return ''
})

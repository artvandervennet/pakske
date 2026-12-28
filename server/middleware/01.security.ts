import { CHANGELOG_FEEDS, indexedPage } from '../../shared/utils/seo'

const STATIC = /^\/(_nuxt|_i18n|uploads|__nuxt)\//
// A list's feed is not among them: it is as private as the list's page.
const OPEN = new Set(['/robots.txt', '/sitemap.xml', ...CHANGELOG_FEEDS])

const HSTS = 'max-age=15552000'

export default defineEventHandler((event) => {
  const path = event.path.split('?')[0]!

  const config = useRuntimeConfig()
  if (config.trustProxy === true && config.session.cookie?.secure !== false) {
    const forwardedProto = getRequestHeader(event, 'x-forwarded-proto')
    const secure = httpsAddress(forwardedProto, getRequestHeader(event, 'x-forwarded-host') ?? getRequestHeader(event, 'host'), event.path)
    // 308, so a form sent over http arrives as the same request.
    if (secure) return sendRedirect(event, secure, 308)
    if (forwardedScheme(forwardedProto) === 'https') setResponseHeader(event, 'Strict-Transport-Security', HSTS)
  }

  if (!STATIC.test(path) && !OPEN.has(path)) {
    // Pages and API answers depend on who is asking. Nothing in between may keep a copy.
    setResponseHeader(event, 'Cache-Control', 'private, no-store')
    appendResponseHeader(event, 'Vary', 'Cookie')
    if (config.noindex === true || !indexedPage(path)) setResponseHeader(event, 'X-Robots-Tag', 'noindex, nofollow')
  }
  setResponseHeader(event, 'X-Content-Type-Options', 'nosniff')
  setResponseHeader(event, 'Referrer-Policy', 'same-origin')
  setResponseHeader(event, 'X-Frame-Options', 'DENY')

  if (!path.startsWith('/api/') || ['GET', 'HEAD', 'OPTIONS'].includes(event.method)) return

  // A browser sends Origin with every request that changes something. If it names another
  // site, that site is trying to act as the logged-in person.
  const origin = getRequestHeader(event, 'origin')
  if (origin) {
    let originHost: string | undefined
    try {
      originHost = new URL(origin).host
    }
    catch {}
    const forwarded = config.trustProxy === true ? getRequestHeader(event, 'x-forwarded-host') : undefined
    if (originHost !== (forwarded ?? getRequestHeader(event, 'host'))) fail(403, 'bad_origin')
  }

  const refusal = bodyRefusal(event.method, path, getRequestHeader(event, 'content-length'), getRequestHeader(event, 'transfer-encoding'))
  if (refusal) fail(refusal, 'too_large')
})

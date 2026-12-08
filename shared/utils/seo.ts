/** The same as the locales in nuxt.config.ts. */
export const SITE_LANGUAGES = [
  { code: 'nl', prefix: '', language: 'nl-BE' },
  { code: 'en', prefix: '/en', language: 'en-GB' },
] as const

export const INDEXED_PAGES = ['/', '/about', '/changelog', '/privacy', '/terms', '/accessibility'] as const

export function pathIn(prefix: string, page: string): string {
  return page === '/' ? prefix || '/' : prefix + page
}

const INDEXED_PATHS = new Set(INDEXED_PAGES.flatMap(page => SITE_LANGUAGES.map(language => pathIn(language.prefix, page))))

export function indexedPage(path: string): string | null {
  const bare = path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path
  if (!INDEXED_PATHS.has(bare)) return null
  const language = SITE_LANGUAGES.find(({ prefix }) => prefix && (bare === prefix || bare.startsWith(`${prefix}/`)))
  return language ? bare.slice(language.prefix.length) || '/' : bare
}

export const CHANGELOG_FEEDS: string[] = SITE_LANGUAGES.map(language => `${pathIn(language.prefix, '/changelog')}/feed.xml`)

export function alternates(origin: string, page: string): { language: string, href: string }[] {
  return SITE_LANGUAGES.map(language => ({ language: language.language, href: origin + pathIn(language.prefix, page) }))
}

const LINK_PREVIEWERS = [
  'facebookexternalhit',
  'Facebot',
  'Twitterbot',
  'LinkedInBot',
  'Slackbot-LinkExpanding',
  'Discordbot',
  'TelegramBot',
  'WhatsApp',
]

const PAGE_ASSETS = ['/_nuxt/', '/_i18n/', '/favicon.ico', '/favicon.svg', '/apple-touch-icon.png', '/preview.png', '/logo']

export function robotsTxt(origin: string): string {
  return [
    '# Chat apps and social sites fetch a link once when someone sends it, to show its title and',
    '# picture with the message. They may read any page, as a visitor who isn\'t logged in.',
    ...LINK_PREVIEWERS.map(agent => `User-agent: ${agent}`),
    'Allow: /',
    'Disallow: /api/',
    '',
    '# Everyone else, search engines too, only the pages about the site itself. A list, a link',
    '# someone was sent and an account\'s pages stay out, and say so themselves (X-Robots-Tag).',
    'User-agent: *',
    ...[...INDEXED_PATHS].map(path => `Allow: ${path}$`),
    ...PAGE_ASSETS.map(path => `Allow: ${path}`),
    // A search engine fetches the sitemap only where this file lets it, like any other address.
    'Allow: /sitemap.xml$',
    ...CHANGELOG_FEEDS.map(path => `Allow: ${path}$`),
    // "/*" and not "/": a proxy may put a group above this file that allows "/" (Cloudflare's managed robots.txt does), and the longer rule wins.
    'Disallow: /*',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n')
}

export function sitemapXml(origin: string): string {
  const urls = INDEXED_PAGES.flatMap(page => alternates(origin, page).map(({ href }) => [
    '  <url>',
    `    <loc>${href}</loc>`,
    ...alternates(origin, page).map(alternate => `    <xhtml:link rel="alternate" hreflang="${alternate.language}" href="${alternate.href}"/>`),
    `    <xhtml:link rel="alternate" hreflang="x-default" href="${alternates(origin, page)[0]!.href}"/>`,
    '  </url>',
  ]))
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...urls.flat(),
    '</urlset>',
    '',
  ].join('\n')
}

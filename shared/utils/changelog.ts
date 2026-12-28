import { rssXml } from './rss'
import { SITE_LANGUAGES, pathIn } from './seo'
import { xmlEscape } from './xml'

export type Release = {
  version: string
  date: string | null
  features: string[]
  fixes: string[]
  other: string[]
}

const VERSION = /^(\d+\.\d+\.\d+)(?:\s+[—–-]\s+(\d{4}-\d{2}-\d{2}))?$/
const KINDS: Record<string, 'features' | 'fixes'> = { 'major changes': 'features', 'minor changes': 'features', 'patch changes': 'fixes' }

export function parseChangelog(markdown: string, dates: Record<string, string> = {}): Release[] {
  const releases: Release[] = []
  let release: Release | undefined
  let kind: 'features' | 'fixes' | 'other' = 'other'
  let open = false
  for (const line of markdown.split(/\r?\n/)) {
    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (heading) {
      open = false
      const text = heading[2]!.trim()
      if (heading[1] === '##') {
        const version = VERSION.exec(text)
        release = version ? { version: version[1]!, date: version[2] ?? dates[version[1]!] ?? null, features: [], fixes: [], other: [] } : undefined
        if (release) releases.push(release)
        kind = 'other'
      }
      else if (heading[1] === '###') {
        kind = KINDS[text.toLowerCase()] ?? 'other'
      }
      continue
    }
    if (!release) continue
    const text = line.trim()
    if (!text) {
      if (!/^\s/.test(line) && !release[kind].length) open = false
      continue
    }
    const bullet = /^[-*]\s+(?:[0-9a-f]{7,40}:\s+)?(.*)$/.exec(line)
    if (bullet) {
      release[kind].push(bullet[1]!.trim())
      open = true
    }
    else if (open && /^\s/.test(line)) {
      const entries = release[kind]
      entries[entries.length - 1] += ` ${text}`
    }
    else {
      release[kind].push(text)
      open = false
    }
  }
  return releases
}

export type Inline = { kind: 'text' | 'code', text: string } | { kind: 'link', text: string, href: string }

export function inline(entry: string): Inline[] {
  const parts: Inline[] = []
  const pattern = /`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^\s<>"()]+)\)|(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)])/g
  let from = 0
  for (const match of entry.matchAll(pattern)) {
    if (match.index > from) parts.push({ kind: 'text', text: entry.slice(from, match.index) })
    if (match[1] !== undefined) parts.push({ kind: 'code', text: match[1] })
    else if (match[2] !== undefined) parts.push({ kind: 'link', text: match[2], href: match[3]! })
    else parts.push({ kind: 'link', text: match[4]!, href: match[4]! })
    from = match.index + match[0].length
  }
  if (from < entry.length) parts.push({ kind: 'text', text: entry.slice(from) })
  return parts
}

/** By number and not by place in the file, so a site set back to an older version finds nothing new. */
export function releasesAfter(releases: Release[], version: string): Release[] {
  const parts = (of: string) => of.split('.').map(Number)
  const from = parts(version)
  return releases.filter((release) => {
    const own = parts(release.version)
    const at = own.findIndex((part, index) => part !== from[index])
    return at !== -1 && own[at]! > from[at]!
  })
}

export const entryText = (entry: string) => inline(entry).map(part => part.kind === 'link' && part.text !== part.href ? `${part.text} (${part.href})` : part.text).join('')

export const entryHtml = (entry: string, linkStyle = '') => inline(entry).map((part) => {
  if (part.kind === 'code') return `<code>${xmlEscape(part.text)}</code>`
  if (part.kind === 'link') return `<a href="${xmlEscape(part.href)}"${linkStyle && ` style="${linkStyle}"`}>${xmlEscape(part.text)}</a>`
  return xmlEscape(part.text)
}).join('')

type Locale = (typeof SITE_LANGUAGES)[number]['code']

const WORDS: Record<Locale, { title: string, description: string, features: string, fixes: string }> = {
  nl: { title: 'Pakske: wat er veranderd is', description: 'Elke versie van Pakske, met wat erbij kwam en wat hersteld is.', features: 'Nieuw', fixes: 'Hersteld' },
  en: { title: 'Pakske changelog', description: 'Every release of Pakske, with what was added and what was fixed.', features: 'New', fixes: 'Fixed' },
}

export const releaseAnchor = (version: string) => `v${version}`

export function changelogFeedXml(releases: Release[], origin: string, locale: Locale): string {
  const language = SITE_LANGUAGES.find(one => one.code === locale)!
  const words = WORDS[locale]
  const page = origin + pathIn(language.prefix, '/changelog')
  const list = (title: string, entries: string[]) =>
    entries.length ? `<h3>${title}</h3><ul>${entries.map(entry => `<li>${entryHtml(entry)}</li>`).join('')}</ul>` : ''
  return rssXml({
    title: words.title,
    link: page,
    description: words.description,
    language: language.language,
    self: `${page}/feed.xml`,
    items: releases.filter(release => release.date).map(release => ({
      title: `Pakske ${release.version}`,
      link: `${page}#${releaseAnchor(release.version)}`,
      guid: `release-${release.version}`,
      // Noon, so the day is the same wherever the reader is.
      date: new Date(`${release.date}T12:00:00Z`),
      html: list(words.features, release.features) + list(words.fixes, release.fixes)
        + (release.other.length ? `<ul>${release.other.map(entry => `<li>${entryHtml(entry)}</li>`).join('')}</ul>` : ''),
    })),
  })
}

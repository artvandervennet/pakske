import { rssXml } from './rss'
import { SITE_LANGUAGES, pathIn } from './seo'
import { xmlEscape } from './xml'

// The changelog page and its feed, read from CHANGELOG.md. Changesets writes that file with every
// release (.github/workflows/release.yml): a heading with the version, "Minor Changes" for what
// was added and "Patch Changes" for what was fixed, each line starting with the commit it came
// from. The first two releases were written by hand, with the date in the heading and lines under
// no heading. Changesets writes no date, and the release page on GitHub is cut from the file by a
// heading that is the version and nothing else, so the dates of later releases are in
// shared/data/release-dates.json (scripts/stamp-changelog.mjs).

export type Release = {
  version: string
  /** The day it was released, as 2026-12-03; null when nothing says. */
  date: string | null
  /** What was added. */
  features: string[]
  /** What was fixed. */
  fixes: string[]
  /** Lines under neither heading. */
  other: string[]
}

const VERSION = /^(\d+\.\d+\.\d+)(?:\s+[—–-]\s+(\d{4}-\d{2}-\d{2}))?$/
const KINDS: Record<string, 'features' | 'fixes'> = { 'major changes': 'features', 'minor changes': 'features', 'patch changes': 'fixes' }

/** The releases in the file, in its order: the newest first. `dates` has the day of a release whose heading has none. */
export function parseChangelog(markdown: string, dates: Record<string, string> = {}): Release[] {
  const releases: Release[] = []
  let release: Release | undefined
  let kind: 'features' | 'fixes' | 'other' = 'other'
  // Whether the next line of text goes on with the last entry or starts one.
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
      // An empty line ends a paragraph, and not an entry of a list: its next lines are indented.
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

/** An entry's sentence in pieces: what stands between backticks is code, and an address is a link. */
export function inline(entry: string): Inline[] {
  const parts: Inline[] = []
  const pattern = /`([^`]+)`|(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)])/g
  let from = 0
  for (const match of entry.matchAll(pattern)) {
    if (match.index > from) parts.push({ kind: 'text', text: entry.slice(from, match.index) })
    if (match[1] !== undefined) parts.push({ kind: 'code', text: match[1] })
    else parts.push({ kind: 'link', text: match[2]!, href: match[2]! })
    from = match.index + match[0].length
  }
  if (from < entry.length) parts.push({ kind: 'text', text: entry.slice(from) })
  return parts
}

const html = (entry: string) => inline(entry).map((part) => {
  if (part.kind === 'code') return `<code>${xmlEscape(part.text)}</code>`
  if (part.kind === 'link') return `<a href="${xmlEscape(part.href)}">${xmlEscape(part.text)}</a>`
  return xmlEscape(part.text)
}).join('')

type Locale = (typeof SITE_LANGUAGES)[number]['code']

// The server has no translations of its own; the page's are in the locale files (changelog.*).
const WORDS: Record<Locale, { title: string, description: string, features: string, fixes: string }> = {
  nl: { title: 'Pakske: wat er veranderd is', description: 'Elke versie van Pakske, met wat erbij kwam en wat hersteld is.', features: 'Nieuw', fixes: 'Hersteld' },
  en: { title: 'Pakske changelog', description: 'Every release of Pakske, with what was added and what was fixed.', features: 'New', fixes: 'Fixed' },
}

/** Where on the changelog page a release is. */
export const releaseAnchor = (version: string) => `v${version}`

/** The changelog as RSS: one item for every release, with whole addresses on `origin`. */
export function changelogFeedXml(releases: Release[], origin: string, locale: Locale): string {
  const language = SITE_LANGUAGES.find(one => one.code === locale)!
  const words = WORDS[locale]
  const page = origin + pathIn(language.prefix, '/changelog')
  const list = (title: string, entries: string[]) =>
    entries.length ? `<h3>${title}</h3><ul>${entries.map(entry => `<li>${html(entry)}</li>`).join('')}</ul>` : ''
  return rssXml({
    title: words.title,
    link: page,
    description: words.description,
    language: language.language,
    self: `${page}/feed.xml`,
    // A release without a day can't be placed in a reader; the test on CHANGELOG.md keeps one from shipping.
    items: releases.filter(release => release.date).map(release => ({
      title: `Pakske ${release.version}`,
      link: `${page}#${releaseAnchor(release.version)}`,
      guid: `release-${release.version}`,
      // Noon, so the day is the same wherever the reader is.
      date: new Date(`${release.date}T12:00:00Z`),
      html: list(words.features, release.features) + list(words.fixes, release.fixes)
        + (release.other.length ? `<ul>${release.other.map(entry => `<li>${html(entry)}</li>`).join('')}</ul>` : ''),
    })),
  })
}

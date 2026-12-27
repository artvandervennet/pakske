import type { PublicWish } from '../../shared/schemas/list'
import type { Db } from '../db/client'
import { setWishCover } from '../domain/wishes'
import { type Cover, FetchError, type FetchOptions, fetchPicture, guardedGet, pictureAt, withinTime } from './guarded-fetch'
import { removeUpload, removeUploads, saveUpload } from './uploads'

export type CoverOptions = FetchOptions

const COVER_NAMES = ['og:image', 'og:image:url', 'og:image:secure_url', 'twitter:image', 'twitter:image:src'] as const

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'' }

export function decodeEntities(text: string): string {
  return text.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z]+));/gi, (whole, hex?: string, decimal?: string, name?: string) => {
    if (name) return NAMED[name.toLowerCase()] ?? whole
    const code = hex ? Number.parseInt(hex, 16) : Number(decimal)
    return code > 0 && code <= 0x10FFFF ? String.fromCodePoint(code) : whole
  })
}

const SPACE = /\s/

export function attributesAt(html: string, from: number): { attributes: Map<string, string>, end: number } | null {
  const attributes = new Map<string, string>()
  let at = from
  for (;;) {
    while (at < html.length && (SPACE.test(html[at]!) || html[at] === '/')) at++
    if (at >= html.length) return null
    if (html[at] === '>') return { attributes, end: at + 1 }
    const nameStart = at
    while (at < html.length && !SPACE.test(html[at]!) && !'=>/'.includes(html[at]!)) at++
    const name = html.slice(nameStart, at).toLowerCase()
    // A stray "=" would otherwise be read as an empty name over and over.
    if (at === nameStart) at++
    while (at < html.length && SPACE.test(html[at]!)) at++
    let value = ''
    if (html[at] === '=') {
      at++
      while (at < html.length && SPACE.test(html[at]!)) at++
      const quote = html[at]
      if (quote === '"' || quote === '\'') {
        const close = html.indexOf(quote, at + 1)
        if (close === -1) return null
        value = html.slice(at + 1, close)
        at = close + 1
      }
      else {
        const valueStart = at
        while (at < html.length && !SPACE.test(html[at]!) && html[at] !== '>') at++
        if (at >= html.length) return null
        value = html.slice(valueStart, at)
      }
    }
    if (name && !attributes.has(name)) attributes.set(name, decodeEntities(value))
  }
}

/**
 * Each character is looked at once: a pattern that searches on to the end of the page from every
 * opener takes seconds on a page made of openers, and nothing else is answered meanwhile.
 */
export function ownMarkup(html: string): string {
  const opener = /<!--|<(script|style)(?=[\s/>])/gi
  let markup = ''
  let from = 0
  for (let match = opener.exec(html); match; match = opener.exec(html)) {
    markup += html.slice(from, match.index)
    let end = -1
    if (match[1]) {
      const closer = new RegExp(`</${match[1]}\\s*>`, 'gi')
      closer.lastIndex = opener.lastIndex
      if (closer.exec(html)) end = closer.lastIndex
    }
    else {
      const at = html.indexOf('-->', opener.lastIndex)
      if (at >= 0) end = at + 3
    }
    if (end < 0) return markup
    from = opener.lastIndex = end
  }
  return markup + html.slice(from)
}

export function coverAddress(html: string, base: string): string | null {
  const markup = ownMarkup(html)
  const found = new Map<string, string[]>()
  const tag = /<(meta|link)(?=[\s/>])/gi
  for (let match = tag.exec(markup); match; match = tag.exec(markup)) {
    const parsed = attributesAt(markup, tag.lastIndex)
    if (!parsed) break
    tag.lastIndex = parsed.end
    const { attributes } = parsed
    const meta = match[1]!.toLowerCase() === 'meta'
    const name = meta
      ? (attributes.get('property') ?? attributes.get('name'))?.trim().toLowerCase()
      : attributes.get('rel')?.trim().toLowerCase()
    const value = attributes.get(meta ? 'content' : 'href')
    if (!name || value === undefined) continue
    found.set(name, [...(found.get(name) ?? []), value])
  }
  for (const name of [...COVER_NAMES, 'image_src']) {
    for (const value of found.get(name) ?? []) {
      // An empty address would resolve to the page itself.
      if (!value.trim()) continue
      try {
        const address = new URL(value.trim(), base)
        if (address.protocol === 'http:' || address.protocol === 'https:') return address.href
      }
      catch {}
    }
  }
  return null
}

export async function loadCover(address: string, options: Partial<CoverOptions> = {}): Promise<Cover> {
  return withinTime(options, async (fetching) => {
    const page = await guardedGet(address, undefined, 'page', fetching)
    const cover = coverAddress(page.data.toString('utf8'), page.url.href)
    if (!cover) throw new FetchError('no_cover')
    return pictureAt(cover, fetching)
  })
}

export async function fetchCover(address: string, options: Partial<CoverOptions> = {}): Promise<Cover | null> {
  return loadCover(address, options).catch(() => null)
}

export const COVER_FETCHES = 30
export const COVER_WINDOW_MS = 10 * 60 * 1000
export const COVER_BUDGET_MS = 6000

export async function keepCover(db: Db, userId: number, token: string, wishId: number, address: string, cover: Cover): Promise<PublicWish | null> {
  return saveCover(cover, (name) => {
    const { wish, unused } = setWishCover(db, userId, token, wishId, address, name)
    return { row: wish, unused }
  })
}

/** Saves a cover's file and gives its name to `set`; the file goes again when that fails. */
export async function saveCover<Row>(cover: Cover, set: (name: string) => { row: Row | null, unused: string[] }): Promise<Row | null> {
  const name = await saveUpload(cover.data, cover.ext)
  try {
    const { row, unused } = set(name)
    await removeUploads(unused)
    return row
  }
  catch {
    await removeUpload(name).catch(() => {})
    return null
  }
}

export async function atLatest<T>(work: Promise<T>, budgetMs: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const waited = new Promise<null>((resolve) => {
    timer = setTimeout(resolve, budgetMs, null)
  })
  try {
    return await Promise.race([work, waited])
  }
  finally {
    clearTimeout(timer)
  }
}

export interface ImportedCover { wishId: number, url: string, image?: string }

let importing: Promise<void> = Promise.resolve()

/** One import after another across the whole site: the lookups and the home connection are shared with everything else. */
export function coverImported(
  db: Db,
  userId: number,
  token: string,
  wanted: readonly ImportedCover[],
  fetchers: { page: (address: string) => Promise<Cover | null>, image: (address: string) => Promise<Cover | null> } = { page: fetchCover, image: fetchPicture },
  budgetMs = COVER_BUDGET_MS,
): Promise<void> {
  const work = async () => {
    for (const { wishId, url, image } of wanted) {
      try {
        const cover = await (image ? fetchers.image(image) : fetchers.page(url))
        if (cover) await keepCover(db, userId, token, wishId, url, cover)
      }
      catch {}
    }
  }
  const mine = importing.then(work)
  importing = mine
  return atLatest(mine, budgetMs).then(() => {})
}

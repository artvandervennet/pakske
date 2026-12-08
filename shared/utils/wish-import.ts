import type { Price } from './price'

export const IMPORT_MAX = 100

export interface ImportItem {
  title: string
  url: string
  image?: string
  price?: Price
}

export interface ImportRead {
  items: ImportItem[]
  unread: string[]
  short: { read: number, total: number | null } | null
}

function comparable(link: string): string {
  try {
    const url = new URL(link)
    return `${url.host.replace(/^www\./, '')}${url.pathname.replace(/\/+$/, '')}${url.search}`.toLowerCase()
  }
  catch {
    return link
  }
}

export function alreadyListed(items: readonly ImportItem[], wishes: readonly { urls: readonly string[] }[]): Set<number> {
  const listed = new Set(wishes.flatMap(wish => wish.urls.map(comparable)))
  const found = new Set<number>()
  items.forEach((item, at) => {
    if (listed.has(comparable(item.url))) found.add(at)
  })
  return found
}

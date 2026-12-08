import { MAX_LINKS } from './wish-edit'
import { hostOf } from './wish-line'

export interface TypedWish {
  title: string
  urls: string[]
  titleFromLink: boolean
}

function isLink(text: string): boolean {
  try {
    const url = new URL(text)
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.host !== '' && text.length <= 2000
  }
  catch {
    return false
  }
}

export function wishFromText(text: string): TypedWish {
  const urls: string[] = []
  let rest = ''
  let from = 0
  for (const match of text.matchAll(/https?:\/\/[^\s<>"'`]+/gi)) {
    const link = match[0].replace(/[.,;:!?)\]}]+$/, '')
    if (!isLink(link)) continue
    const known = urls.includes(link)
    if (!known && urls.length === MAX_LINKS) continue
    if (!known) urls.push(link)
    rest += text.slice(from, match.index)
    from = match.index + link.length
  }
  if (!urls.length) return { title: text, urls, titleFromLink: false }
  const title = (rest + text.slice(from))
    .replace(/\(\s*\)|\[\s*\]|\{\s*\}/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s:;,.\-–—]+|[\s:;,.\-–—]+$/g, '')
  if (title) return { title, urls, titleFromLink: false }
  return { title: hostOf(urls[0]) ?? urls[0]!, urls, titleFromLink: true }
}

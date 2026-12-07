import { MAX_LINKS } from './wish-edit'
import { hostOf } from './wish-line'

/** What the one field of a new wish was filled with, taken apart. */
export interface TypedWish {
  title: string
  urls: string[]
  /** The title is the shop's name, standing in until the page of the first link gives the product's. */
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

/**
 * The wish in what someone typed or pasted into the field of a new wish. Links in it become the
 * wish's links, in their order and as many as a wish holds, and the words beside them its title.
 * A link alone gets its shop's name as the title, and says so, for the server to put the name
 * its page gives in its place. Text without a link is the title, untouched.
 */
export function wishFromText(text: string): TypedWish {
  const urls: string[] = []
  let rest = ''
  let from = 0
  for (const match of text.matchAll(/https?:\/\/[^\s<>"'`]+/gi)) {
    // What closes a sentence or a bracket around a link isn't part of it.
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
    // The brackets a link stood in, and what led up to it or closed its sentence.
    .replace(/\(\s*\)|\[\s*\]|\{\s*\}/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s:;,.\-–—]+|[\s:;,.\-–—]+$/g, '')
  if (title) return { title, urls, titleFromLink: false }
  return { title: hostOf(urls[0]) ?? urls[0]!, urls, titleFromLink: true }
}

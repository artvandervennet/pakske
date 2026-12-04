// Text on its way into XML or HTML. A wish's title is whatever someone typed or pasted, and one
// character XML doesn't allow makes a feed reader refuse the whole feed.

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }

/** The characters XML 1.0 allows: tab, line ends, and everything from the space up but the two halves of a pair on their own. */
const NOT_XML = /[^\t\n\r -퟿-�\u{10000}-\u{10FFFF}]/gu

/** The text as it may stand between two tags or in an attribute, in XML and in HTML. */
export function xmlEscape(text: string): string {
  return text.replace(NOT_XML, '').replace(/[&<>"']/g, character => ENTITIES[character]!)
}

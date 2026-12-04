// What the privacy page, the terms and the accessibility statement say, as an outline of sentences
// from the locale files; the about page's (about.ts) is made the same way. The pages are the same for every site that runs
// Pakske except for who runs it, so that part comes from the site's settings: a sentence that
// names them is only in the outline when the site knows the name. The same goes for the
// companies that carry its traffic and store its backups.

import { NEW_ISSUE_URL, SOURCE_URL } from './source'

/** Who runs this site, from NUXT_PUBLIC_OPERATOR_*. Each is '' when it isn't set. */
export interface Operator {
  /** The person or organisation that answers for the site. */
  name: string
  /** Where questions and requests about someone's data go. */
  email: string
  /** A company that carries the traffic to the server: a tunnel or a proxy. */
  network: string
  /** A company that stores the backups made each night, encrypted before they leave the server. */
  backups: string
}

export type LegalBlock
  = | { kind: 'text', key: string }
    | { kind: 'list', keys: string[] }
    /** An address to write to, shown as a link that opens a mail. */
    | { kind: 'mail', address: string }
    /** A link on a line of its own: a path on this site, or an address elsewhere. */
    | { kind: 'link', key: string, to: string }

export interface LegalSection {
  /** Also the section's anchor on the page. */
  id: string
  title: string
  blocks: LegalBlock[]
}

/** A section of `page`: plain names become paragraphs, an array of names a list. */
export function section(page: string, id: string, blocks: (string | string[] | LegalBlock)[]): LegalSection {
  const key = (name: string) => `${page}.${id}.${name}`
  return {
    id,
    title: key('title'),
    blocks: blocks.map((block): LegalBlock => {
      if (typeof block === 'string') return { kind: 'text', key: key(block) }
      if (Array.isArray(block)) return { kind: 'list', keys: block.map(key) }
      return block
    }),
  }
}

/** Where questions go: the address when the site has one, otherwise the person themselves. */
function contact(operator: Operator): (string | LegalBlock)[] {
  return operator.email ? ['mail', { kind: 'mail', address: operator.email }] : ['ask']
}

export function privacyOutline(operator: Operator): LegalSection[] {
  return [
    section('privacy', 'who', [operator.name ? 'named' : 'unnamed', ...contact(operator)]),
    section('privacy', 'what', ['intro', ['account', 'lists', 'giving', 'messages', 'visited', 'sharing', 'friends', 'santa'], 'address', 'errors', 'nothing']),
    section('privacy', 'see', ['link', 'preview', 'feed', 'buyers', 'owners', 'messages', 'picture', 'hidden', 'friends', 'santa']),
    section('privacy', 'where', ['server', 'firebase', 'transfer', 'passwords', 'google', ...(operator.network ? ['network'] : []), ...(operator.backups ? ['backups'] : []), 'shops', 'nobody']),
    section('privacy', 'cookies', ['intro', ['login', 'opened', 'google', 'scheme']]),
    section('privacy', 'why', ['service', 'needed', 'safety']),
    section('privacy', 'keep', ['until', 'account', 'stays', 'deleted', 'links', 'erase', operator.backups ? 'nightly' : 'backups']),
    section('privacy', 'rights', ['self', 'ask', 'authority']),
  ]
}

export function termsOutline(operator: Operator): LegalSection[] {
  return [
    section('terms', 'site', [operator.name ? 'named' : 'unnamed', 'agree']),
    section('terms', 'account', ['name', 'password', 'full']),
    section('terms', 'lists', ['open', 'together']),
    section('terms', 'content', ['yours', { kind: 'link', key: 'terms.content.privacy', to: '/privacy' }, 'rules', 'abuse', 'removal']),
    section('terms', 'surprise', ['ask']),
    section('terms', 'giving', ['tick', 'shops']),
    section('terms', 'asis', ['offered', 'loss', 'liability']),
    section('terms', 'ending', ['you', 'site']),
    section('terms', 'software', ['open', { kind: 'link', key: 'terms.software.source', to: SOURCE_URL }]),
    section('terms', 'changes', ['date', ...contact(operator)]),
  ]
}

// The sections of the model accessibility statement that Belgian public bodies use (Commission
// Implementing Decision (EU) 2018/1523), in its order. The law that makes them use it doesn't
// cover a site like this one, so the statement says it follows the model of its own accord, and
// sends a complaint to Unia rather than to the ombudsman a public body answers to. What doesn't
// meet the standard comes from a check of the site: a change that fixes one of those, or adds a
// new one, belongs on the page too, with a new date in `accessibility.updated`.
export function accessibilityOutline(operator: Operator): LegalSection[] {
  return [
    section('accessibility', 'statement', [operator.name ? 'named' : 'unnamed', 'scope', 'model']),
    section('accessibility', 'status', ['partial']),
    section('accessibility', 'content', ['intro', ['photos', 'count'], 'outside']),
    section('accessibility', 'method', ['date', 'self', 'manual', 'untested']),
    section('accessibility', 'feedback', ['stuck', ...contact(operator), 'software', { kind: 'link', key: 'accessibility.feedback.issue', to: NEW_ISSUE_URL }]),
    section('accessibility', 'enforcement', ['public', 'unia']),
  ]
}

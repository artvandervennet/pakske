import { NEW_ISSUE_URL, SOURCE_URL } from './source'

export interface Operator {
  name: string
  email: string
  network: string
  backups: string
}

export type LegalBlock
  = | { kind: 'text', key: string }
    | { kind: 'list', keys: string[] }
    | { kind: 'mail', address: string }
    | { kind: 'link', key: string, to: string }

export interface LegalSection {
  id: string
  title: string
  blocks: LegalBlock[]
}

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

function contact(operator: Operator): (string | LegalBlock)[] {
  return operator.email ? ['mail', { kind: 'mail', address: operator.email }] : ['ask']
}

export function privacyOutline(operator: Operator, mails = false): LegalSection[] {
  return [
    section('privacy', 'who', [operator.name ? 'named' : 'unnamed', ...contact(operator)]),
    section('privacy', 'what', ['intro', ['account', 'lists', 'giving', 'received', 'messages', 'visited', 'followed', 'sharing', 'friends', 'santa', ...(mails ? ['mails'] : [])], 'address', 'errors', 'nothing']),
    section('privacy', 'see', ['link', 'preview', 'feed', 'buyers', 'owners', 'ideas', 'messages', 'picture', 'hidden', 'friends', 'santa']),
    section('privacy', 'where', ['server', 'firebase', 'transfer', 'passwords', 'google', ...(operator.network ? ['network'] : []), ...(operator.backups ? ['backups'] : []), ...(mails ? ['mails'] : []), 'shops', 'nobody']),
    section('privacy', 'cookies', ['intro', ['login', 'opened', 'google', 'scheme', 'spoiler']]),
    section('privacy', 'why', ['service', 'needed', 'safety', ...(mails ? ['mails'] : [])]),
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

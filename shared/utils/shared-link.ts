export type SharedLinkKind = 'santa' | 'invite' | 'friend'

const KINDS: Record<string, SharedLinkKind> = { s: 'santa', j: 'invite', f: 'friend' }

export function sharedLinkKind(path: string | null | undefined): SharedLinkKind | null {
  const letter = /^(?:\/[a-z]{2})?\/([sjf])\/[^/?#]+/.exec(path ?? '')?.[1]
  return letter ? KINDS[letter]! : null
}

export function namesAll(title: string, names: string[]): boolean {
  const lower = title.toLocaleLowerCase()
  return names.length > 0 && names.every(name => lower.includes(name.toLocaleLowerCase()))
}

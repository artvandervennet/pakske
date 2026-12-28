import type { FirebaseLogin, GoogleCredential, GoogleLogin, Identity } from '../server/domain/accounts'
import type { MailLink } from '../shared/schemas/mail-link'

interface Account {
  uid: string
  email: string
  password: string | null
  name: string | null
  emailVerified: boolean
  googleSub: string | null
  ended?: boolean
}

export function fakeIdentity() {
  const accounts: Account[] = []
  const sent: string[] = []
  const confirmations: string[] = []
  const changes: { uid: string, email: string, locale?: string, continueUrl?: string }[] = []
  const tooOld = new Set<string>()
  const refusing = new Set<string>()
  const links = new Map<string, MailLink & { uid: string }>()
  let next = 1

  const loginOf = (account: Account): FirebaseLogin =>
    ({ uid: account.uid, email: account.email, idToken: `id:${account.uid}`, refreshToken: `rt:${account.uid}`, name: account.name ?? '' })
  const byToken = (token: string, prefix: string) => accounts.find(account => `${prefix}:${account.uid}` === token)

  const identity: Identity = {
    async signIn(email, password) {
      const account = accounts.find(a => a.email === email)
      if (!account || account.password === null || account.password !== password) return null
      account.ended = false
      return loginOf(account)
    },
    async signUp(email, password, name) {
      if (accounts.some(a => a.email === email)) return 'email_exists'
      const account = { uid: `uid-${next++}`, email, password, name: name ?? null, emailVerified: false, googleSub: null }
      accounts.push(account)
      return loginOf(account)
    },
    async google(credential: GoogleCredential, linkTo?: string): Promise<GoogleLogin> {
      const [, sub, email] = (credential.idToken ?? '').split(':') as [string, string, string]
      const linked = accounts.find(a => a.googleSub === sub)
      if (linkTo) {
        const me = byToken(linkTo, 'id')
        if (!me) throw new Error('bad id token')
        if (linked && linked !== me) return { kind: 'taken' }
        me.googleSub = sub
        return { kind: 'ok', login: loginOf(me), googleSub: sub, name: 'From Google', emailVerified: true }
      }
      if (linked) {
        linked.ended = false
        return { kind: 'ok', login: { ...loginOf(linked), email }, googleSub: sub, name: 'From Google', emailVerified: true }
      }
      const same = accounts.find(a => a.email === email)
      if (same && same.emailVerified) return { kind: 'needs_password', email }
      if (same) {
        same.password = null
        same.googleSub = sub
        same.emailVerified = true
        return { kind: 'ok', login: loginOf(same), googleSub: sub, name: 'From Google', emailVerified: true }
      }
      const account = { uid: `uid-${next++}`, email, password: null, name: 'Lotte Peeters', emailVerified: true, googleSub: sub }
      accounts.push(account)
      return { kind: 'ok', login: loginOf(account), googleSub: sub, name: 'Lotte Peeters', emailVerified: true }
    },
    async sendPasswordReset(email) {
      sent.push(email)
    },
    async refresh(refreshToken) {
      const account = byToken(refreshToken, 'rt')
      if (!account || account.ended) return null
      return { ...loginOf(account), signedInAt: Date.now() - (tooOld.has(account.uid) ? 60 * 60 * 1000 : 1000) }
    },
    async gone(refreshToken) {
      return !byToken(refreshToken, 'rt')
    },
    async changePassword(idToken, password) {
      const account = byToken(idToken, 'id')!
      account.password = password
      return loginOf(account)
    },
    async account(idToken) {
      const account = byToken(idToken, 'id')!
      return { email: account.email, emailVerified: account.emailVerified, providers: [...(account.password !== null ? ['password'] : []), ...(account.googleSub ? ['google.com'] : [])] }
    },
    async sendConfirmation(idToken) {
      confirmations.push(byToken(idToken, 'id')!.email)
    },
    async requestEmailChange(idToken, newEmail, options = {}) {
      const account = byToken(idToken, 'id')
      if (!account || refusing.has(account.uid)) return 'reauth_needed'
      if (accounts.some(a => a.email === newEmail)) return 'email_exists'
      changes.push({ uid: account.uid, email: newEmail, ...options })
      return 'sent'
    },
    async deleteAccount(idToken) {
      const account = byToken(idToken, 'id')
      if (!account) return 'deleted'
      if (refusing.has(account.uid)) return 'reauth_needed'
      accounts.splice(accounts.indexOf(account), 1)
      return 'deleted'
    },
    async unlinkGoogle(idToken) {
      byToken(idToken, 'id')!.googleSub = null
    },
    async setName(idToken, name) {
      byToken(idToken, 'id')!.name = name
    },
    async checkMailLink(code) {
      const link = links.get(code)
      if (!link || !accounts.some(a => a.uid === link.uid)) return null
      const { uid: _uid, ...rest } = link
      return rest
    },
    async confirmPasswordReset(code, password) {
      const link = links.get(code)
      const account = accounts.find(a => a.uid === link?.uid)
      if (!link || !account || link.kind !== 'reset_password') return null
      links.delete(code)
      account.password = password
      account.ended = true
      return { email: account.email }
    },
    async applyMailLink(code) {
      const link = links.get(code)
      const account = accounts.find(a => a.uid === link?.uid)
      if (!link || !account || link.kind === 'reset_password') return null
      if (link.kind !== 'verify_email' && accounts.some(a => a !== account && a.email === link.email)) return null
      links.delete(code)
      account.emailVerified = true
      if (link.kind !== 'verify_email') {
        account.email = link.email
        account.ended = true
      }
      return { uid: account.uid, email: account.email }
    },
  }

  function mailLink(kind: MailLink['kind'], email: string, other?: string): string {
    const account = accounts.find(a => a.email === email)
    if (!account) throw new Error(`no account has ${email}`)
    const code = `code-${links.size + 1}-${kind}`
    const moves = kind === 'change_email' || kind === 'recover_email'
    links.set(code, { uid: account.uid, kind, email: moves ? other! : email, ...(moves ? { previous: email } : {}) })
    return code
  }

  function confirm(email: string): void {
    const change = changes.find(c => c.email === email)
    const account = accounts.find(a => a.uid === change?.uid)
    if (!change || !account) throw new Error(`no mail went to ${email}`)
    changes.splice(changes.indexOf(change), 1)
    account.email = email
    account.emailVerified = true
    account.ended = true
  }

  return { identity, accounts, sent, confirmations, changes, tooOld, refusing, confirm, mailLink }
}

export const googleCredential = (sub: string, email: string): GoogleCredential =>
  ({ idToken: `google:${sub}:${email.toLowerCase()}`, email, requestUri: 'http://localhost/auth/google' })

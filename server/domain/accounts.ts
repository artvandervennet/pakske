import { count, eq } from 'drizzle-orm'
import type { MailLink } from '../../shared/schemas/mail-link'
import type { Db } from '../db/client'
import { users } from '../db/schema'
import { DomainError } from './errors'
import { createUser, deleteUser, findUserByEmail, type AccountLocale } from './users'

export interface FirebaseLogin {
  uid: string
  email: string
  idToken: string
  refreshToken: string
  name?: string
  signedInAt?: number
}

export interface GoogleCredential {
  idToken?: string
  accessToken?: string
  requestUri: string
  email?: string
}

export type GoogleLogin =
  | { kind: 'ok', login: FirebaseLogin, googleSub: string, name: string | null, emailVerified: boolean }
  | { kind: 'needs_password', email: string }
  | { kind: 'taken' }

export interface Identity {
  signIn: (email: string, password: string) => Promise<FirebaseLogin | null>
  signUp: (email: string, password: string, name?: string) => Promise<FirebaseLogin | 'email_exists'>
  google: (credential: GoogleCredential, linkTo?: string) => Promise<GoogleLogin>
  sendPasswordReset: (email: string, options?: { locale?: string, continueUrl?: string }) => Promise<void>
  refresh: (refreshToken: string) => Promise<FirebaseLogin | null>
  gone: (refreshToken: string) => Promise<boolean>
  changePassword: (idToken: string, password: string) => Promise<FirebaseLogin>
  account: (idToken: string) => Promise<{ email: string, providers: string[], emailVerified: boolean }>
  sendConfirmation: (idToken: string, options?: { locale?: string, continueUrl?: string }) => Promise<void>
  unlinkGoogle: (idToken: string) => Promise<void>
  setName: (idToken: string, name: string) => Promise<void>
  requestEmailChange: (idToken: string, newEmail: string, options?: { locale?: string, continueUrl?: string }) => Promise<'sent' | 'email_exists' | 'reauth_needed'>
  deleteAccount: (idToken: string) => Promise<'deleted' | 'reauth_needed'>
  checkMailLink: (code: string) => Promise<MailLink | null>
  confirmPasswordReset: (code: string, password: string) => Promise<{ email: string } | null>
  applyMailLink: (code: string) => Promise<{ uid: string, email: string } | null>
}

type User = typeof users.$inferSelect
type CheckLegacy = (hash: string, password: string) => Promise<boolean>

function findByUid(db: Db, uid: string) {
  return db.select().from(users).where(eq(users.firebaseUid, uid)).get()
}

function accountOf(db: Db, login: FirebaseLogin): User {
  const known = findByUid(db, login.uid)
  if (known) return withAddress(db, known, login.email)
  const byEmail = findUserByEmail(db, login.email)
  if (byEmail && !byEmail.firebaseUid) {
    db.update(users).set({ firebaseUid: login.uid, passwordHash: null }).where(eq(users.id, byEmail.id)).run()
    return { ...byEmail, firebaseUid: login.uid, passwordHash: null }
  }
  return createUser(db, { email: login.email, displayName: login.email.split('@')[0]!.slice(0, 60), passwordHash: null, firebaseUid: login.uid })
}

function withAddress(db: Db, user: User, email: string): User {
  if (!email || email === user.email) return user
  return db.transaction((tx) => {
    if (findUserByEmail(tx, email)) return user
    // Whether the new one is confirmed is asked of Firebase again.
    tx.update(users).set({ email, emailConfirmedAt: null }).where(eq(users.id, user.id)).run()
    return { ...user, email, emailConfirmedAt: null }
  }, { behavior: 'immediate' })
}

function markConfirmed(db: Db, user: User): User {
  if (user.emailConfirmedAt !== null) return user
  const emailConfirmedAt = new Date()
  db.update(users).set({ emailConfirmedAt }).where(eq(users.id, user.id)).run()
  return { ...user, emailConfirmedAt }
}

/** What Firebase knows of the address: which one it is, and whether its owner followed a link to it. */
function withFirebase(db: Db, user: User, account: { email: string, emailVerified: boolean }): User {
  const now = withAddress(db, user, account.email)
  return account.emailVerified && now.email === account.email ? markConfirmed(db, now) : now
}

export async function confirmAddress(
  db: Db,
  identity: Identity,
  userId: number,
  refreshToken: string | undefined,
  options: { ask: boolean, locale?: string, continueUrl?: string },
): Promise<'confirmed' | 'sent' | 'waiting'> {
  const user = db.select().from(users).where(eq(users.id, userId)).get()
  const login = user && refreshToken ? await identity.refresh(refreshToken) : null
  if (!user || !login || login.uid !== user.firebaseUid) return 'waiting'
  if (withFirebase(db, user, await identity.account(login.idToken)).emailConfirmedAt !== null) return 'confirmed'
  if (!options.ask) return 'waiting'
  await identity.sendConfirmation(login.idToken, { locale: options.locale, continueUrl: options.continueUrl })
  return 'sent'
}

async function tellName(identity: Identity, login: FirebaseLogin, name: string) {
  if (login.name === name) return
  try {
    await identity.setName(login.idToken, name)
  }
  catch {
  }
}

export async function renameAtFirebase(identity: Identity, refreshToken: string | undefined, name: string) {
  if (!refreshToken) return
  try {
    const login = await identity.refresh(refreshToken)
    if (login) await identity.setName(login.idToken, name)
  }
  catch {
  }
}

export async function logIn(db: Db, identity: Identity, email: string, password: string, checkLegacy: CheckLegacy) {
  const login = await identity.signIn(email, password)
  if (login) {
    const user = accountOf(db, login)
    await tellName(identity, login, user.displayName)
    return { user, login }
  }

  const legacy = findUserByEmail(db, email)
  if (!legacy?.passwordHash || legacy.firebaseUid || !(await checkLegacy(legacy.passwordHash, password))) return null
  const made = await identity.signUp(email, password, legacy.displayName)
  if (made === 'email_exists') return null
  return { user: accountOf(db, made), login: made }
}

export async function register(
  db: Db,
  identity: Identity,
  input: { email: string, displayName: string, password: string, locale?: AccountLocale, holidayMail?: boolean },
  options: { maxUsers?: number } = {},
) {
  if (options.maxUsers !== undefined && db.select({ n: count() }).from(users).get()!.n >= options.maxUsers) throw new DomainError('registration_closed')
  if (findUserByEmail(db, input.email)) throw new DomainError('email_taken')
  const login = await identity.signUp(input.email, input.password, input.displayName)
  if (login === 'email_exists') throw new DomainError('email_taken')
  const user = createUser(db, { email: input.email, displayName: input.displayName, passwordHash: null, firebaseUid: login.uid, holidayMail: input.holidayMail ? 'on' : 'off' }, { ...options, locale: input.locale })
  return { user, login }
}

function movedAtFirebase(db: Db, googleSub: string, uid: string): User | undefined {
  if (!googleSub) return undefined
  const user = db.select().from(users).where(eq(users.googleSub, googleSub)).get()
  if (!user) return undefined
  db.update(users).set({ firebaseUid: uid }).where(eq(users.id, user.id)).run()
  return { ...user, firebaseUid: uid }
}

export async function logInWithGoogle(db: Db, identity: Identity, credential: GoogleCredential, options: { maxUsers?: number, locale?: AccountLocale } = {}) {
  // Asked before Firebase hears of it: Firebase would make an account for the address, and that
  // account would then stand in the way of the old password moving there.
  const legacy = credential.email ? findUserByEmail(db, credential.email.trim().toLowerCase()) : undefined
  if (legacy && !legacy.firebaseUid) throw new DomainError('google_email_taken')
  const result = await identity.google(credential)
  if (result.kind !== 'ok') throw new DomainError('google_email_taken')
  const { login } = result
  const known = findByUid(db, login.uid) ?? movedAtFirebase(db, result.googleSub, login.uid)
  if (known) {
    db.update(users).set({ googleSub: result.googleSub }).where(eq(users.id, known.id)).run()
    const account = await identity.account(login.idToken)
    await tellName(identity, login, known.displayName)
    return { user: withFirebase(db, { ...known, googleSub: result.googleSub }, account), login }
  }
  if (findUserByEmail(db, login.email)) throw new DomainError('google_email_taken')
  if (!result.emailVerified) throw new DomainError('google_unverified')
  const displayName = (result.name?.trim() || login.email.split('@')[0]!).slice(0, 60)
  const user = createUser(db, { email: login.email, displayName, passwordHash: null, firebaseUid: login.uid, googleSub: result.googleSub, emailConfirmedAt: new Date() }, options)
  await tellName(identity, login, displayName)
  return { user, login }
}

async function idTokenFor(identity: Identity, refreshToken: string | undefined): Promise<FirebaseLogin> {
  const login = refreshToken ? await identity.refresh(refreshToken) : null
  if (!login) throw new DomainError('reauth_needed')
  return login
}

export async function linkGoogle(db: Db, identity: Identity, userId: number, refreshToken: string | undefined, credential: GoogleCredential) {
  const current = await idTokenFor(identity, refreshToken)
  const result = await identity.google(credential, current.idToken)
  if (result.kind !== 'ok') throw new DomainError('google_taken')
  db.update(users).set({ googleSub: result.googleSub }).where(eq(users.id, userId)).run()
  return result.login
}

export async function unlinkGoogle(db: Db, identity: Identity, userId: number, refreshToken: string | undefined) {
  const current = await idTokenFor(identity, refreshToken)
  if (!(await identity.account(current.idToken)).providers.includes('password')) throw new DomainError('password_needed')
  await identity.unlinkGoogle(current.idToken)
  db.update(users).set({ googleSub: null }).where(eq(users.id, userId)).run()
}

export function knownSignInMethods(user: User) {
  return { hasPassword: user.googleSub === null || user.passwordHash !== null, google: user.googleSub !== null }
}

export async function signInMethods(db: Db, identity: Identity, user: User, refreshToken: string | undefined) {
  const current = user.firebaseUid && refreshToken ? await identity.refresh(refreshToken) : null
  if (!current) return { email: user.email, confirmed: user.emailConfirmedAt !== null, ...knownSignInMethods(user) }
  const account = await identity.account(current.idToken)
  const { providers } = account
  const now = withFirebase(db, user, account)
  return { email: now.email, confirmed: now.emailConfirmedAt !== null, hasPassword: providers.includes('password'), google: providers.includes('google.com') }
}

async function checkPassword(db: Db, identity: Identity, user: User, password: string, checkLegacy: CheckLegacy, refreshToken: string | undefined): Promise<FirebaseLogin> {
  const checked = await logIn(db, identity, user.email, password, checkLegacy)
  if (checked && checked.user.id === user.id) return checked.login
  if (user.firebaseUid && refreshToken && !(await identity.refresh(refreshToken))) throw new DomainError('reauth_needed')
  throw new DomainError('wrong_password')
}

const RECENT_LOGIN_MS = 5 * 60 * 1000

async function reauthenticate(db: Db, identity: Identity, user: User, refreshToken: string | undefined, currentPassword: string | undefined, checkLegacy: CheckLegacy): Promise<FirebaseLogin> {
  if (currentPassword !== undefined) return checkPassword(db, identity, user, currentPassword, checkLegacy, refreshToken)
  if (user.passwordHash !== null) throw new DomainError('wrong_password')
  const current = await idTokenFor(identity, refreshToken)
  if (current.uid !== user.firebaseUid) throw new DomainError('reauth_needed')
  if ((await identity.account(current.idToken)).providers.includes('password')) throw new DomainError('wrong_password')
  if (current.signedInAt === undefined || Date.now() - current.signedInAt > RECENT_LOGIN_MS) throw new DomainError('reauth_needed')
  return current
}

export async function changePassword(db: Db, identity: Identity, user: User, current: string, next: string, checkLegacy: CheckLegacy, refreshToken?: string) {
  const checked = await checkPassword(db, identity, user, current, checkLegacy, refreshToken)
  return identity.changePassword(checked.idToken, next)
}

/**
 * An address another account here has is refused before anything is sent, but only once the
 * person showed it is them: otherwise an open browser could ask which addresses have an account.
 */
export async function requestEmailChange(
  db: Db,
  identity: Identity,
  user: User,
  refreshToken: string | undefined,
  input: { email: string, currentPassword?: string, locale?: string, continueUrl?: string },
  checkLegacy: CheckLegacy,
) {
  if (input.email === user.email) throw new DomainError('email_same')
  const login = await reauthenticate(db, identity, user, refreshToken, input.currentPassword, checkLegacy)
  if (findUserByEmail(db, input.email)) throw new DomainError('email_taken')
  const answer = await identity.requestEmailChange(login.idToken, input.email, { locale: input.locale, continueUrl: input.continueUrl })
  if (answer === 'email_exists') throw new DomainError('email_taken')
  if (answer === 'reauth_needed') throw new DomainError('reauth_needed')
  return login
}

/**
 * Firebase goes first: were it the other way round and Firebase failed, the next login would
 * find a Firebase account without one here and make an empty one.
 */
export async function deleteAccount(
  db: Db,
  identity: Identity,
  user: User,
  refreshToken: string | undefined,
  currentPassword: string | undefined,
  checkLegacy: CheckLegacy,
): Promise<{ unused: string[] }> {
  if (user.firebaseUid === null && user.passwordHash !== null) {
    if (currentPassword === undefined || !(await checkLegacy(user.passwordHash, currentPassword))) throw new DomainError('wrong_password')
  }
  else if (!(refreshToken && await identity.gone(refreshToken))) {
    const login = await reauthenticate(db, identity, user, refreshToken, currentPassword, checkLegacy)
    if ((await identity.deleteAccount(login.idToken)) === 'reauth_needed') throw new DomainError('reauth_needed')
  }
  return deleteUser(db, user.id)
}

export async function followMailLink(db: Db, identity: Identity, code: string, password?: string): Promise<MailLink | null> {
  const link = await identity.checkMailLink(code)
  if (!link) return null
  if (link.kind === 'reset_password') {
    if (password === undefined) throw new DomainError('validation')
    return (await identity.confirmPasswordReset(code, password)) ? link : null
  }
  const applied = await identity.applyMailLink(code)
  if (!applied) return null
  const user = findByUid(db, applied.uid)
  // The link was in a mail to the address it leaves the account with.
  if (user) withFirebase(db, user, { email: applied.email || link.email, emailVerified: true })
  return link
}

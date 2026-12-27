import type { H3Event } from 'h3'
import type { ZodType } from 'zod'
import { fieldErrors } from '../../shared/schemas/input'
import { DomainError, type DomainErrorCode } from '../domain/errors'
import { LIST_TOKEN } from '../domain/tokens'
import { findUserById, sessionBelongsTo } from '../domain/users'
import { mergeVisits } from '../domain/visits'

const STATUS: Record<DomainErrorCode, number> = {
  not_found: 404,
  forbidden: 403,
  validation: 422,
  email_taken: 409,
  email_same: 409,
  registration_closed: 403,
  list_limit: 409,
  list_limit_ever: 409,
  wish_limit: 409,
  already_on_list: 409,
  wish_limit_ever: 409,
  section_limit: 409,
  note_limit: 409,
  gift_limit: 409,
  received_limit: 409,
  idea_limit: 409,
  person_limit: 409,
  message_limit: 409,
  quantity_exceeded: 409,
  wish_removed: 409,
  list_shared: 409,
  last_owner: 409,
  invite_closed: 409,
  google_unverified: 403,
  google_email_taken: 409,
  google_taken: 409,
  password_needed: 409,
  wrong_password: 403,
  reauth_needed: 401,
  friend_limit: 409,
  request_limit: 409,
  not_friends: 404,
  santa_drawn: 409,
  santa_too_few: 409,
  santa_full: 409,
  santa_limit: 409,
}

export function fail(statusCode: number, code: string, fields?: Record<string, string>): never {
  throw createError({ statusCode, statusMessage: code, data: { code, fields } })
}

export function domain<T>(fn: () => T): T {
  try {
    return fn()
  }
  catch (error) {
    if (error instanceof DomainError) fail(STATUS[error.code], error.code)
    throw error
  }
}

export async function domainAsync<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  }
  catch (error) {
    if (error instanceof DomainError) fail(STATUS[error.code], error.code)
    throw error
  }
}

export async function readInput<T>(event: H3Event, schema: ZodType<T>): Promise<T> {
  const body = await readBody(event).catch(() => null)
  const result = schema.safeParse(body ?? {})
  if (!result.success) fail(422, 'validation', fieldErrors(result.error))
  return result.data
}

export function idParam(event: H3Event, name = 'id'): number {
  const id = Number(getRouterParam(event, name))
  if (!Number.isInteger(id) || id < 1) fail(404, 'not_found')
  return id
}

export function tokenParam(event: H3Event, name = 'token'): string {
  const token = String(getRouterParam(event, name))
  if (!LIST_TOKEN.test(token)) fail(404, 'not_found')
  return token
}

export function requestParam(event: H3Event, name = 'id'): string {
  const id = String(getRouterParam(event, name))
  if (!/^[0-9a-f-]{36}$/.test(id)) fail(404, 'not_found')
  return id
}

export async function startSession(event: H3Event, user: SessionAccount, login: { refreshToken: string }) {
  await replaceUserSession(event, { user: sessionUserOf(user), secure: { firebaseRefreshToken: login.refreshToken } })
  mergeVisits(useDb(), user.id, readOpened(event))
  clearOpened(event)
}

/**
 * Reading the session of a request without a cookie makes an empty one and sets its cookie, and
 * the privacy page says the login cookie starts at the login.
 */
function hasSessionCookie(event: H3Event): boolean {
  return getCookie(event, useRuntimeConfig(event).session.name ?? 'nuxt-auth-session') !== undefined
}

export async function firebaseRefreshToken(event: H3Event): Promise<string | undefined> {
  if (!hasSessionCookie(event)) return undefined
  return (await getUserSession(event)).secure?.firebaseRefreshToken
}

type SessionAccount = { id: number, displayName: string, anonymousDefault: boolean, currency: string, createdAt: Date }

export function sessionUserOf(user: SessionAccount) {
  return { id: user.id, displayName: user.displayName, anonymousDefault: user.anonymousDefault, currency: user.currency, createdAt: user.createdAt.getTime() }
}

async function sessionUser(event: H3Event) {
  if (!hasSessionCookie(event)) return undefined
  const session = await getUserSession(event)
  if (!session.user) {
    await clearUserSession(event)
    return undefined
  }
  const user = findUserById(useDb(), session.user.id)
  if (!sessionBelongsTo(session.user, user)) {
    await clearUserSession(event)
    return undefined
  }
  return user
}

export async function sessionUserId(event: H3Event): Promise<number | null> {
  return (await sessionUser(event))?.id ?? null
}

export async function requireUser(event: H3Event) {
  const user = await sessionUser(event)
  if (!user) fail(401, 'unauthorized')
  return user
}

export function clientIp(event: H3Event): string {
  if (useRuntimeConfig().trustProxy === true) {
    const forwarded = lastForwardedFor(getRequestHeader(event, 'x-forwarded-for'))
    if (forwarded) return forwarded
  }
  return getRequestIP(event) ?? 'unknown'
}

export function siteOrigin(event: H3Event): string {
  return getRequestURL(event, { xForwardedHost: useRuntimeConfig().trustProxy === true }).origin
}

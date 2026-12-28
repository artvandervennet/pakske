import { afterEach, describe, expect, it, vi } from 'vitest'
import { firebaseIdentity } from '../server/utils/firebase'

// `fail` is the server's own helper (server/utils/http.ts), which Nitro hands every
// server file; here it throws what the API would answer.

interface Call { url: string, body: Record<string, unknown>, headers: Record<string, string> }
interface Refusal { statusCode: number, code: string, fields?: Record<string, string> }

function firebase(...answers: ({ error: string } | Record<string, unknown>)[]) {
  const calls: Call[] = []
  vi.stubGlobal('fetch', async (url: string, init: { body: string, headers: Record<string, string> }) => {
    const body = init.body.startsWith('{') ? JSON.parse(init.body) : Object.fromEntries(new URLSearchParams(init.body))
    calls.push({ url, body, headers: init.headers })
    const answer = answers.shift() ?? {}
    return 'error' in answer
      ? new Response(JSON.stringify({ error: { message: answer.error } }), { status: 400 })
      : new Response(JSON.stringify(answer), { status: 200 })
  })
  vi.stubGlobal('fail', (statusCode: number, code: string, fields?: Record<string, string>) => {
    throw Object.assign(new Error(code), { statusCode, code, fields })
  })
  return { identity: firebaseIdentity('key'), calls }
}

async function refusal(promise: Promise<unknown>): Promise<Refusal | undefined> {
  try {
    await promise
    return undefined
  }
  catch (error) {
    return error as Refusal
  }
}

const session = { localId: 'uid-1', email: 'Art@Example.test', idToken: 'id', refreshToken: 'rt' }

afterEach(() => vi.unstubAllGlobals())

describe('a password Firebase finds too weak', () => {
  it.each(['WEAK_PASSWORD : Password should be at least 6 characters', 'PASSWORD_DOES_NOT_MEET_REQUIREMENTS : Missing password requirements: [Password must contain at least 8 characters]'])('is a too short password on the form, not a broken server: %s', async (error) => {
    const signUp = await refusal(firebase({ error }).identity.signUp('art@example.test', 'short'))
    expect(signUp).toMatchObject({ statusCode: 422, code: 'validation', fields: { password: 'password_short' } })
    const change = await refusal(firebase({ error }).identity.changePassword('id', 'short'))
    expect(change).toMatchObject({ statusCode: 422, code: 'validation', fields: { newPassword: 'password_short' } })
  })

  it('leaves a password Firebase takes alone', async () => {
    const { identity } = firebase(session, session)
    expect(await identity.signUp('art@example.test', 'long enough')).toMatchObject({ uid: 'uid-1', email: 'art@example.test' })
    expect(await identity.changePassword('id', 'long enough')).toMatchObject({ uid: 'uid-1' })
  })
})

describe('a new address', () => {
  const sent = (calls: Call[]) => calls.map(call => call.body)

  it('asks Firebase to mail the new address a link, in the page\'s language, back to the login page', async () => {
    const { identity, calls } = firebase({ email: 'art@example.test' })
    expect(await identity.requestEmailChange('id', 'art@new.test', { locale: 'en', continueUrl: 'https://pakske.example/en/login' })).toBe('sent')
    expect(calls[0]!.url).toContain('/v1/accounts:sendOobCode?key=key')
    expect(calls[0]!.headers).toMatchObject({ 'X-Firebase-Locale': 'en' })
    expect(sent(calls)).toEqual([{ requestType: 'VERIFY_AND_CHANGE_EMAIL', idToken: 'id', newEmail: 'art@new.test', continueUrl: 'https://pakske.example/en/login' }])
  })

  it('sends the mail without the way back when Firebase doesn\'t know the site\'s address', async () => {
    const { identity, calls } = firebase({ error: 'UNAUTHORIZED_DOMAIN : DOMAIN_NOT_ALLOWLISTED' }, {})
    expect(await identity.requestEmailChange('id', 'art@new.test', { continueUrl: 'https://pakske.example/login' })).toBe('sent')
    expect(sent(calls)[1]).toEqual({ requestType: 'VERIFY_AND_CHANGE_EMAIL', idToken: 'id', newEmail: 'art@new.test' })
  })

  it('says so when the address has an account', async () => {
    expect(await firebase({ error: 'EMAIL_EXISTS' }).identity.requestEmailChange('id', 'mom@example.test')).toBe('email_exists')
  })

  it.each(['CREDENTIAL_TOO_OLD_LOGIN_AGAIN', 'TOKEN_EXPIRED', 'INVALID_ID_TOKEN', 'USER_NOT_FOUND'])('asks to log in again on %s', async (error) => {
    expect(await firebase({ error }).identity.requestEmailChange('id', 'art@new.test')).toBe('reauth_needed')
  })

  it('names the field when Firebase finds the address no address', async () => {
    expect(await refusal(firebase({ error: 'INVALID_NEW_EMAIL' }).identity.requestEmailChange('id', 'art@new'))).toMatchObject({ statusCode: 422, fields: { email: 'invalid_email' } })
  })

  it('is too many tries when Firebase says so', async () => {
    expect(await refusal(firebase({ error: 'TOO_MANY_ATTEMPTS_TRY_LATER' }).identity.requestEmailChange('id', 'art@new.test'))).toMatchObject({ statusCode: 429, code: 'rate_limited' })
  })

  it('still breaks on an answer nobody expected', async () => {
    await expect(firebase({ error: 'OPERATION_NOT_ALLOWED' }).identity.requestEmailChange('id', 'art@new.test')).rejects.toThrow('OPERATION_NOT_ALLOWED')
  })
})

describe('what Firebase holds about an account', () => {
  it('is its address and the ways it logs in', async () => {
    const { identity, calls } = firebase({ users: [{ email: 'Art@New.test', passwordHash: 'x', providerUserInfo: [{ providerId: 'password' }, { providerId: 'google.com' }] }] })
    expect(await identity.account('id')).toEqual({ email: 'art@new.test', providers: ['password', 'google.com'], emailVerified: false })
    expect(calls[0]!.url).toContain('/v1/accounts:lookup?key=key')
  })
})

describe('the link that confirms an address', () => {
  it('is asked for with the login of whoever wants it, in their language', async () => {
    const { identity, calls } = firebase({})
    await identity.sendConfirmation('id', { locale: 'nl', continueUrl: 'https://pakske.example/login' })
    expect(calls[0]!.url).toContain('/v1/accounts:sendOobCode?key=key')
    expect(calls[0]!.body).toEqual({ requestType: 'VERIFY_EMAIL', idToken: 'id', continueUrl: 'https://pakske.example/login' })
  })
})

describe('deleting an account at Firebase', () => {
  it('deletes the account the token is for', async () => {
    const { identity, calls } = firebase({})
    expect(await identity.deleteAccount('id')).toBe('deleted')
    expect(calls[0]!.url).toContain('/v1/accounts:delete?key=key')
    expect(calls[0]!.body).toEqual({ idToken: 'id' })
  })

  it('counts an account that is already gone as deleted', async () => {
    expect(await firebase({ error: 'USER_NOT_FOUND' }).identity.deleteAccount('id')).toBe('deleted')
  })

  it.each(['CREDENTIAL_TOO_OLD_LOGIN_AGAIN', 'TOKEN_EXPIRED', 'INVALID_ID_TOKEN'])('asks to log in again on %s', async (error) => {
    expect(await firebase({ error }).identity.deleteAccount('id')).toBe('reauth_needed')
  })

  it('still breaks on an answer nobody expected', async () => {
    await expect(firebase({ error: 'OPERATION_NOT_ALLOWED' }).identity.deleteAccount('id')).rejects.toThrow('OPERATION_NOT_ALLOWED')
  })
})

describe("the name in Firebase's mails", () => {
  it('goes along with a new account, and comes back with a login', async () => {
    const { identity, calls } = firebase(session, { ...session, displayName: 'Art' }, session)
    await identity.signUp('art@example.test', 'long enough', 'Art')
    expect(calls[0]!.body).toMatchObject({ email: 'art@example.test', displayName: 'Art' })
    expect(await identity.signIn('art@example.test', 'long enough')).toMatchObject({ name: 'Art' })
    expect(await identity.signIn('art@example.test', 'long enough')).toMatchObject({ name: '' })
  })

  it('is changed for the account the token is for', async () => {
    const { identity, calls } = firebase({})
    await identity.setName('id', 'Art VdV')
    expect(calls[0]!.url).toContain('/v1/accounts:update?key=key')
    expect(calls[0]!.body).toEqual({ idToken: 'id', displayName: 'Art VdV' })
  })
})

describe('a login kept in the cookie', () => {
  const idToken = (claims: Record<string, unknown>) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`

  it('comes back renewed, with when the person logged in', async () => {
    const { identity, calls } = firebase({ id_token: idToken({ auth_time: 1_700_000_000 }), refresh_token: 'rt-2', user_id: 'uid-1' })
    expect(await identity.refresh('rt-1')).toMatchObject({ uid: 'uid-1', refreshToken: 'rt-2', signedInAt: 1_700_000_000_000 })
    expect(calls[0]!.body).toEqual({ grant_type: 'refresh_token', refresh_token: 'rt-1' })
  })

  it('doesn\'t know when the person logged in from a token it can\'t read', async () => {
    const { identity } = firebase({ id_token: 'not a token', refresh_token: 'rt-2', user_id: 'uid-1' })
    expect((await identity.refresh('rt-1'))!.signedInAt).toBeUndefined()
  })

  it('tells an account that is gone at Firebase from a login that merely ended', async () => {
    expect(await firebase({ error: 'USER_NOT_FOUND' }).identity.gone('rt')).toBe(true)
    expect(await firebase({ error: 'TOKEN_EXPIRED' }).identity.gone('rt')).toBe(false)
    expect(await firebase({ error: 'INVALID_REFRESH_TOKEN' }).identity.gone('rt')).toBe(false)
    expect(await firebase({ id_token: 'x', refresh_token: 'rt-2', user_id: 'uid-1' }).identity.gone('rt')).toBe(false)
  })
})

describe("a link from one of Firebase's mails", () => {
  it('is read without a new password, which uses nothing up', async () => {
    const { identity, calls } = firebase({ email: 'Art@Example.test', requestType: 'PASSWORD_RESET' })
    expect(await identity.checkMailLink('code')).toEqual({ kind: 'reset_password', email: 'art@example.test' })
    expect(calls[0]!.url).toContain('/v1/accounts:resetPassword?key=key')
    expect(calls[0]!.body).toEqual({ oobCode: 'code' })
  })

  it('names the address the account gets, and the one it has or loses', async () => {
    const change = firebase({ email: 'art@example.test', newEmail: 'Art@New.test', requestType: 'VERIFY_AND_CHANGE_EMAIL' })
    expect(await change.identity.checkMailLink('code')).toEqual({ kind: 'change_email', email: 'art@new.test', previous: 'art@example.test' })
    const bare = firebase({ newEmail: 'art@new.test', requestType: 'VERIFY_AND_CHANGE_EMAIL' })
    expect(await bare.identity.checkMailLink('code')).toEqual({ kind: 'change_email', email: 'art@new.test' })
    const back = firebase({ email: 'art@example.test', newEmail: 'art@new.test', requestType: 'RECOVER_EMAIL' })
    expect(await back.identity.checkMailLink('code')).toEqual({ kind: 'recover_email', email: 'art@example.test', previous: 'art@new.test' })
    const verify = firebase({ email: 'art@example.test', requestType: 'VERIFY_EMAIL' })
    expect(await verify.identity.checkMailLink('code')).toEqual({ kind: 'verify_email', email: 'art@example.test' })
  })

  it.each(['EXPIRED_OOB_CODE', 'INVALID_OOB_CODE', 'USER_DISABLED', 'EMAIL_NOT_FOUND'])('no longer works when Firebase says %s', async (error) => {
    expect(await firebase({ error }).identity.checkMailLink('code')).toBeNull()
    expect(await firebase({ error }).identity.confirmPasswordReset('code', 'long enough')).toBeNull()
    expect(await firebase({ error }).identity.applyMailLink('code')).toBeNull()
  })

  it('is no link this site has a page for when it is of another kind', async () => {
    expect(await firebase({ email: 'art@example.test', requestType: 'EMAIL_SIGNIN' }).identity.checkMailLink('code')).toBeNull()
  })

  it('sets the new password with the code', async () => {
    const { identity, calls } = firebase({ email: 'Art@Example.test', requestType: 'PASSWORD_RESET' })
    expect(await identity.confirmPasswordReset('code', 'long enough')).toEqual({ email: 'art@example.test' })
    expect(calls[0]!.url).toContain('/v1/accounts:resetPassword?key=key')
    expect(calls[0]!.body).toEqual({ oobCode: 'code', newPassword: 'long enough' })
  })

  it('answers a password Firebase finds too weak on the form', async () => {
    const weak = await refusal(firebase({ error: 'WEAK_PASSWORD : Password should be at least 6 characters' }).identity.confirmPasswordReset('code', 'short'))
    expect(weak).toMatchObject({ statusCode: 422, code: 'validation', fields: { newPassword: 'password_short' } })
  })

  it('is used on the account, and answers which account and its address now', async () => {
    const { identity, calls } = firebase({ localId: 'uid-1', email: 'Art@New.test', emailVerified: true })
    expect(await identity.applyMailLink('code')).toEqual({ uid: 'uid-1', email: 'art@new.test' })
    expect(calls[0]!.url).toContain('/v1/accounts:update?key=key')
    expect(calls[0]!.body).toEqual({ oobCode: 'code' })
  })

  it('no longer works when someone else took the new address meanwhile', async () => {
    expect(await firebase({ error: 'EMAIL_EXISTS' }).identity.applyMailLink('code')).toBeNull()
  })

  it('still breaks on an answer nobody expected', async () => {
    await expect(firebase({ error: 'INTERNAL_ERROR' }).identity.checkMailLink('code')).rejects.toThrow('INTERNAL_ERROR')
    await expect(firebase({ error: 'INTERNAL_ERROR' }).identity.applyMailLink('code')).rejects.toThrow('INTERNAL_ERROR')
  })
})

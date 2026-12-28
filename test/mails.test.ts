import { readFileSync } from 'node:fs'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import type { Db } from '../server/db/client'
import { friendships, listFollows, listWishes, users } from '../server/db/schema'
import { confirmAddress, followMailLink, register, signInMethods } from '../server/domain/accounts'
import { dueChangelogMails, followChangelog } from '../server/domain/changelog-mail'
import { digestSent, dueDigests, followedLists, followList, isFollowing, unfollowList } from '../server/domain/follows'
import { setShownTo } from '../server/domain/friends'
import { dueHolidayMails, HOLIDAY_MAILS_A_DAY } from '../server/domain/holiday-mail'
import { getListView } from '../server/domain/list-view'
import { deleteList, relinkList } from '../server/domain/lists'
import { stopMails } from '../server/domain/mail-stop'
import { changelogMail, holidayMail, updatesMail } from '../server/domain/mails'
import { addNote } from '../server/domain/notes'
import { listNotices } from '../server/domain/notices'
import { setPurchase } from '../server/domain/purchases'
import { updateProfile } from '../server/domain/users'
import { rememberList, takeOffPage } from '../server/domain/visits'
import { deleteWish } from '../server/domain/wishes'
import { mailToken, readMailToken } from '../server/utils/mail-token'
import { resendMailer, type Mail, type MailResult } from '../server/utils/mailer'
import { sendDueMails } from '../server/utils/send-mails'
import { registerInput } from '../shared/schemas/input'
import { entryHtml, entryText, parseChangelog, releasesAfter, type Release } from '../shared/utils/changelog'
import { fakeIdentity } from './fake-identity'
import { addList, addOwner, addUser, addWishTo, codeOf, makeDb } from './helpers'

const secret = 'a secret of at least thirty-two characters'
const site = 'https://pakske.example'
// Brussels is an hour ahead of UTC in winter.
const at = (day: string, time: string) => new Date(`${day}T${time}:00+01:00`)
const noon = at('2027-12-01', '12:00')
const evening = at('2027-12-01', '18:00')

function confirm(db: Db, userId: number) {
  db.update(users).set({ emailConfirmedAt: noon }).where(eq(users.id, userId)).run()
}

/** A wish that came onto its lists at a moment of the test's choosing. */
function wishAt(db: Db, userId: number, token: string, title: string, moment: Date) {
  const wish = addWishTo(db, userId, token, title)
  db.update(listWishes).set({ addedAt: moment }).where(eq(listWishes.wishId, wish.id)).run()
  return wish
}

function outbox(answer: (mail: Mail, n: number) => MailResult = () => 'sent', releases: Release[] = []) {
  const mails: Mail[] = []
  const tried: Mail[] = []
  const refused = new Set<string>()
  const run = (db: Db, now: Date) => sendDueMails(db, async (mail) => {
    tried.push(mail)
    const result = answer(mail, tried.length)
    if (result === 'sent') mails.push(mail)
    return result
  }, { site, secret, releases, pause: 0 }, refused, now)
  return { mails, tried, run }
}

function setup() {
  const db = makeDb()
  const [lotte, griet, mom] = [addUser(db, 'lotte'), addUser(db, 'griet'), addUser(db, 'mom')]
  const kerst = addList(db, lotte.id, 'Kerst')
  const jarig = addList(db, griet.id, 'Verjaardag')
  wishAt(db, lotte.id, kerst, 'Al langer', at('2027-11-20', '10:00'))
  for (const token of [kerst, jarig]) {
    rememberList(db, mom.id, token)
    followList(db, mom.id, token, noon)
  }
  confirm(db, mom.id)
  return { db, lotte, griet, mom, kerst, jarig }
}

describe('the mail about new wishes', () => {
  it('is one a day, with everything new on every list someone follows', async () => {
    const { db, lotte, griet, mom, kerst, jarig } = setup()
    const lego = wishAt(db, lotte.id, kerst, 'Lego', at('2027-12-01', '13:00'))
    const boek = wishAt(db, griet.id, jarig, 'Boek & pen', at('2027-12-01', '14:00'))
    wishAt(db, griet.id, jarig, 'Sjaal', at('2027-12-01', '15:00'))
    const { mails, run } = outbox()
    expect(await run(db, evening)).toBe(1)
    const [mail] = mails
    expect(mail).toMatchObject({ to: mom.email, subject: 'Nieuwe wensen van Lotte en Griet' })
    expect(mail!.text).toContain('Lotte voegde 1 wens toe\nOp Kerst:')
    expect(mail!.text).toContain('Griet voegde 2 wensen toe\nOp Verjaardag:')
    expect(mail!.html).toContain(`href="${site}/l/${kerst}#wish-${lego.id}"`)
    expect(mail!.html).toContain(`href="${site}/l/${jarig}#wish-${boek.id}"`)
    expect(mail!.html).toContain('Boek &amp; pen')
    expect(mail!.html + mail!.text).not.toContain('Al langer')

    wishAt(db, lotte.id, kerst, 'Nog iets', at('2027-12-01', '18:05'))
    expect(await run(db, at('2027-12-01', '19:00'))).toBe(0)
    expect(await run(db, at('2027-12-02', '17:00'))).toBe(1)
    expect(mails[1]!.text).toContain('Nog iets')
    expect(mails[1]!.text).not.toMatch(/Lego|Sjaal/)
    expect(await run(db, at('2027-12-03', '17:00'))).toBe(0)
  })

  it('keeps a wish that was too fresh for the next day', async () => {
    const { db, lotte, kerst } = setup()
    wishAt(db, lotte.id, kerst, 'Lego', at('2027-12-01', '13:00'))
    wishAt(db, lotte.id, kerst, 'Net erbij', at('2027-12-01', '17:50'))
    const { mails, run } = outbox()
    expect(await run(db, evening)).toBe(1)
    expect(mails[0]!.text).not.toContain('Net erbij')
    expect(await run(db, at('2027-12-02', '17:00'))).toBe(1)
    expect(mails[1]!.text).toContain('Net erbij')
    expect(mails[1]!.text).not.toContain('Lego')
  })

  it('is still one a day when the first held one list, and another was followed after it', async () => {
    const { db, lotte, griet, mom, kerst, jarig } = setup()
    wishAt(db, lotte.id, kerst, 'Lego', at('2027-12-01', '13:00'))
    const { mails, run } = outbox()
    expect(await run(db, evening)).toBe(1)
    wishAt(db, griet.id, jarig, 'Sjaal', at('2027-12-01', '18:05'))
    const later = addList(db, griet.id, 'Later')
    rememberList(db, mom.id, later)
    followList(db, mom.id, later, at('2027-12-01', '18:10'))
    wishAt(db, griet.id, later, 'Muts', at('2027-12-01', '18:15'))
    expect(await run(db, at('2027-12-01', '19:30'))).toBe(0)
    expect(await run(db, at('2027-12-02', '17:00'))).toBe(1)
    expect(mails[1]!.text).toMatch(/Sjaal[^]*Muts/)
  })

  it('waits for the evening, for a wish to settle, and for a confirmed address', () => {
    const { db, lotte, mom, kerst } = setup()
    wishAt(db, lotte.id, kerst, 'Lego', at('2027-12-01', '16:50'))
    expect(dueDigests(db, at('2027-12-01', '16:59'))).toEqual([])
    expect(dueDigests(db, at('2027-12-01', '17:00'))).toEqual([])
    expect(dueDigests(db, at('2027-12-01', '17:30'))).toHaveLength(1)
    expect(dueDigests(db, at('2027-12-01', '21:00'))).toEqual([])
    db.update(users).set({ emailConfirmedAt: null }).where(eq(users.id, mom.id)).run()
    expect(dueDigests(db, evening)).toEqual([])
  })

  it('leaves out a wish that is gone again, and one that is the reader\'s own', () => {
    const { db, lotte, mom, kerst } = setup()
    const gone = wishAt(db, lotte.id, kerst, 'Vergissing', at('2027-12-01', '13:00'))
    deleteWish(db, lotte.id, kerst, gone.id)
    expect(dueDigests(db, evening)).toEqual([])
    wishAt(db, lotte.id, kerst, 'Samen', at('2027-12-01', '13:00'))
    expect(dueDigests(db, evening)).toHaveLength(1)
    addOwner(db, kerst, mom.id)
    expect(dueDigests(db, evening)).toEqual([])
  })

  it('goes to nobody who lost the list, and never tells them its new address', () => {
    const cuts: ((world: ReturnType<typeof setup>) => void)[] = [
      ({ db, lotte, kerst }) => void relinkList(db, lotte.id, kerst),
      ({ db, mom, kerst }) => takeOffPage(db, mom.id, kerst),
      ({ db, lotte, kerst }) => void deleteList(db, lotte.id, kerst),
      ({ db, mom, kerst }) => unfollowList(db, mom.id, kerst),
    ]
    for (const cut of cuts) {
      const world = setup()
      wishAt(world.db, world.lotte.id, world.kerst, 'Lego', at('2027-12-01', '13:00'))
      cut(world)
      expect(dueDigests(world.db, evening)).toEqual([])
      expect(followedLists(world.db, world.mom.id).map(list => list.title)).toEqual(['Verjaardag'])
    }
  })

  it('does not start again by itself when a list comes back on someone\'s page', () => {
    const { db, lotte, mom, kerst } = setup()
    const { token } = relinkList(db, lotte.id, kerst)
    rememberList(db, mom.id, token)
    expect(isFollowing(db, mom.id, token)).toBe(false)
  })

  it('can only be asked for a live list of someone else that is on your page', () => {
    const { db, lotte, griet, kerst } = setup()
    expect(codeOf(() => followList(db, lotte.id, kerst))).toBe('forbidden')
    expect(codeOf(() => followList(db, griet.id, kerst))).toBe('not_found')
  })

  it('is the same whatever buyers did, and the owner sees nothing of who follows', () => {
    const { db, lotte, griet, mom, kerst } = setup()
    const lego = wishAt(db, lotte.id, kerst, 'Lego', at('2027-12-01', '13:00'))
    const quiet = JSON.stringify(dueDigests(db, evening))
    rememberList(db, griet.id, kerst)
    setPurchase(db, kerst, lego.id, griet.id, 1, false)
    addNote(db, kerst, lego.id, griet.id, 'Ik neem deze.')
    expect(JSON.stringify(dueDigests(db, evening))).toBe(quiet)
    const before = JSON.stringify([getListView(db, kerst, lotte.id), listNotices(db, lotte.id)])
    unfollowList(db, mom.id, kerst)
    expect(JSON.stringify([getListView(db, kerst, lotte.id), listNotices(db, lotte.id)])).toBe(before)
  })

  it.each(['follows', 'holiday-mail', 'mails', 'mail-stop'])('is made by code that reads no purchases or notes (%s)', (file) => {
    expect(readFileSync(`server/domain/${file}.ts`, 'utf8')).not.toMatch(/purchases|notes/i)
  })
})

describe('un-sharing a list with a friend', () => {
  it('ends their mails about it', () => {
    const { db, lotte, mom, kerst } = setup()
    db.insert(friendships).values({ userLow: Math.min(lotte.id, mom.id), userHigh: Math.max(lotte.id, mom.id) }).run()
    setShownTo(db, lotte.id, kerst, [mom.id])
    expect(isFollowing(db, mom.id, kerst)).toBe(true)
    setShownTo(db, lotte.id, kerst, [])
    expect(db.select().from(listFollows).where(eq(listFollows.userId, mom.id)).all()).toHaveLength(1)
  })
})

describe('sending', () => {
  it('stops when Resend has no room left, and goes on later without sending twice', async () => {
    const { db, lotte, griet, mom, kerst } = setup()
    rememberList(db, griet.id, kerst)
    followList(db, griet.id, kerst, noon)
    confirm(db, griet.id)
    wishAt(db, lotte.id, kerst, 'Lego', at('2027-12-01', '13:00'))
    const full = outbox((_, n) => n === 2 ? 'stop' : 'sent')
    expect(await full.run(db, evening)).toBe(1)
    expect(await full.run(db, at('2027-12-01', '18:15'))).toBe(1)
    expect(full.mails.map(mail => mail.to).sort()).toEqual([griet.email, mom.email].sort())
    expect(full.tried[1]!.key).toBe(full.tried[2]!.key)
  })

  it('does not keep trying a mail that was turned down, and still sends the rest', async () => {
    const { db, lotte, griet, mom, kerst } = setup()
    rememberList(db, griet.id, kerst)
    followList(db, griet.id, kerst, noon)
    confirm(db, griet.id)
    wishAt(db, lotte.id, kerst, 'Lego', at('2027-12-01', '13:00'))
    const box = outbox(mail => mail.to === griet.email ? 'refused' : 'sent')
    expect(await box.run(db, evening)).toBe(1)
    expect(await box.run(db, at('2027-12-01', '18:15'))).toBe(0)
    expect(box.mails.map(mail => mail.to)).toEqual([mom.email])
    expect(box.tried).toHaveLength(2)
  })

  it('hands Resend what it asks for', async () => {
    const calls: { url: string, init: RequestInit }[] = []
    const answer = (status: number, body: object) => resendMailer({ key: 'k', from: 'Pakske <p@example.test>', replyTo: 'me@example.test' }, async (url, init) => {
      calls.push({ url: String(url), init: init! })
      return new Response(JSON.stringify(body), { status })
    })
    const mail: Mail = { to: 'mom@example.test', subject: 'S', html: '<p>', text: 't', unsubscribe: `${site}/mail/x`, key: 'once' }
    expect(await answer(200, { id: '1' })(mail)).toBe('sent')
    expect(calls[0]!.url).toBe('https://api.resend.com/emails')
    expect(calls[0]!.init.headers).toMatchObject({ 'Authorization': 'Bearer k', 'Idempotency-Key': 'once' })
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({
      from: 'Pakske <p@example.test>', to: ['mom@example.test'], subject: 'S', html: '<p>', text: 't', reply_to: 'me@example.test',
      headers: { 'List-Unsubscribe': `<${site}/mail/x>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
    })
    expect(await answer(429, { name: 'daily_quota_exceeded' })(mail)).toBe('stop')
    expect(await answer(500, {})(mail)).toBe('stop')
    expect(await answer(422, { name: 'validation_error' })(mail)).toBe('refused')
  })
})

describe('the yearly reminder', () => {
  const asks = (db: Db, name: string, holidayMail: 'off' | 'on' | 'before', confirmed: boolean) => {
    const user = addUser(db, name)
    db.update(users).set({ holidayMail, emailConfirmedAt: confirmed ? noon : null, createdAt: at('2026-12-01', '12:00') }).where(eq(users.id, user.id)).run()
    return user
  }

  it('goes to who asked for it and confirmed, and to accounts from before', () => {
    const db = makeDb()
    asks(db, 'nee', 'off', true)
    asks(db, 'ja', 'on', true)
    asks(db, 'onbevestigd', 'on', false)
    asks(db, 'vroeger', 'before', false)
    expect(dueHolidayMails(db, at('2027-11-01', '10:00')).map(user => user.displayName)).toEqual(['Ja', 'Vroeger'])
  })

  it('goes once a year, in the first half of November, by day', async () => {
    const db = makeDb()
    asks(db, 'ja', 'on', true)
    for (const [day, time] of [['2027-10-31', '12:00'], ['2027-11-16', '12:00'], ['2027-11-01', '09:59'], ['2027-11-01', '20:00']] as const) {
      expect(dueHolidayMails(db, at(day, time)), `${day} ${time}`).toEqual([])
    }
    const { mails, run } = outbox()
    expect(await run(db, at('2027-11-01', '10:00'))).toBe(1)
    expect(await run(db, at('2027-11-01', '10:15'))).toBe(0)
    expect(await run(db, at('2027-11-10', '10:00'))).toBe(0)
    expect(await run(db, at('2028-11-01', '10:00'))).toBe(1)
    expect(mails[0]!.text).toContain(`${site}/lists`)
  })

  it('leaves room for the other mails, and does the rest the next day', async () => {
    const db = makeDb()
    for (let n = 0; n < HOLIDAY_MAILS_A_DAY + 5; n++) asks(db, `p${n}`, 'before', false)
    const { run } = outbox()
    expect(await run(db, at('2027-11-01', '10:00'))).toBe(HOLIDAY_MAILS_A_DAY)
    expect(await run(db, at('2027-11-01', '10:15'))).toBe(0)
    expect(await run(db, at('2027-11-02', '10:00'))).toBe(5)
  })

  it('is off for a new account unless the box was ticked', async () => {
    expect(registerInput.parse({ email: 'a@b.be', displayName: 'A', password: 'long enough' }).holidayMail).toBe(false)
    const db = makeDb()
    const { identity } = fakeIdentity()
    const input = { email: 'art@example.test', displayName: 'Art', password: 'long enough' }
    expect((await register(db, identity, input)).user.holidayMail).toBe('off')
    expect((await register(db, identity, { ...input, email: 'b@example.test', holidayMail: true })).user.holidayMail).toBe('on')
  })
})

describe('confirming an address', () => {
  it('asks Firebase for a link once, and knows when it was followed', async () => {
    const db = makeDb()
    const { identity, confirmations, mailLink } = fakeIdentity()
    const { user, login } = await register(db, identity, { email: 'art@example.test', displayName: 'Art', password: 'long enough' })
    expect(user.emailConfirmedAt).toBeNull()
    expect(await confirmAddress(db, identity, user.id, login.refreshToken, { ask: true })).toBe('sent')
    expect(await confirmAddress(db, identity, user.id, login.refreshToken, { ask: false })).toBe('waiting')
    expect(confirmations).toEqual(['art@example.test'])
    await followMailLink(db, identity, mailLink('verify_email', 'art@example.test'))
    expect(db.select().from(users).where(eq(users.id, user.id)).get()!.emailConfirmedAt).not.toBeNull()
  })

  it('is seen in Settings when the link was followed on Firebase\'s own page', async () => {
    const db = makeDb()
    const { identity, accounts } = fakeIdentity()
    const { user, login } = await register(db, identity, { email: 'art@example.test', displayName: 'Art', password: 'long enough' })
    expect(await signInMethods(db, identity, user, login.refreshToken)).toMatchObject({ confirmed: false })
    accounts[0]!.emailVerified = true
    expect(await signInMethods(db, identity, user, login.refreshToken)).toMatchObject({ confirmed: true })
  })
})

describe('an unsubscribe link', () => {
  it('stops one kind of mail, for the account it was made for', () => {
    const { db, mom } = setup()
    updateProfile(db, mom.id, { holidayMail: true })
    const stop = (kind: 'updates' | 'holiday') => readMailToken(mailToken({ userId: mom.id, createdAt: mom.createdAt.getTime(), kind }, secret), secret)!
    expect(stopMails(db, stop('updates'))).toBe(true)
    expect(followedLists(db, mom.id)).toEqual([])
    expect(db.select().from(users).where(eq(users.id, mom.id)).get()!.holidayMail).toBe('on')
    expect(stopMails(db, stop('holiday'))).toBe(true)
    expect(db.select().from(users).where(eq(users.id, mom.id)).get()!.holidayMail).toBe('off')
    expect(stopMails(db, { ...stop('holiday'), createdAt: 1 })).toBe(false)
  })

  it('is refused when anything in it was changed', () => {
    const token = mailToken({ userId: 12, createdAt: 34, kind: 'updates' }, secret)
    expect(readMailToken(token, secret)).toEqual({ userId: 12, createdAt: 34, kind: 'updates' })
    for (const bad of [token.replace('12-', '13-'), token.replace('updates', 'holiday'), `${token.slice(0, -2)}xx`, '', 'x.y']) expect(readMailToken(bad, secret), bad).toBeNull()
    expect(readMailToken(token, 'another secret')).toBeNull()
  })
})

describe('the mail about new versions', () => {
  const versions = (...list: string[]) => parseChangelog(list.map(version => `## ${version}\n\n### Minor Changes\n\n- abcdef1: Adds \`<${version}>\`. See https://example.com/${version}\n`).join('\n'))
  const old = versions('1.9.0', '1.8.0')

  function follower(confirmed = true) {
    const db = makeDb()
    const mom = addUser(db, 'mom')
    followChangelog(db, mom.id, old)
    if (confirmed) confirm(db, mom.id)
    return { db, mom }
  }

  it('reads a link with words of its own', () => {
    const entry = 'Uses [artui](https://github.com/x/artui), see https://example.com/a.'
    expect(entryText(entry)).toBe('Uses artui (https://github.com/x/artui), see https://example.com/a.')
    expect(entryHtml(entry)).toBe('Uses <a href="https://github.com/x/artui">artui</a>, see <a href="https://example.com/a">https://example.com/a</a>.')
  })

  it('compares versions by number', () => {
    expect(releasesAfter(versions('2.0.0', '1.10.0', '1.9.1', '1.9.0', '1.8.5'), '1.9.0').map(one => one.version)).toEqual(['2.0.0', '1.10.0', '1.9.1'])
  })

  it('says nothing about the versions that were already out', async () => {
    const { db } = follower()
    expect(await outbox(undefined, old).run(db, evening)).toBe(0)
  })

  it('is one a day, in the evening, with every version since the last', async () => {
    const { db } = follower()
    const now = versions('1.10.0', '1.9.1', '1.9.0', '1.8.0')
    const first = outbox(undefined, now)
    expect(await first.run(db, noon)).toBe(0)
    expect(await first.run(db, evening)).toBe(1)
    expect(await first.run(db, at('2027-12-02', '18:00'))).toBe(0)
    expect(first.mails[0]!.subject).toBe('Nieuw op Pakske: versies 1.10.0 en 1.9.1')
    expect(first.mails[0]!.text).toContain(`${site}/changelog#v1.10.0`)
    expect(first.mails[0]!.html).toContain('&lt;1.10.0&gt;')
    expect(first.mails[0]!.html).not.toContain('1.8.0')
    const next = outbox(undefined, versions('1.11.0', '1.10.0'))
    expect(await next.run(db, at('2027-12-02', '18:15'))).toBe(1)
    const later = outbox(undefined, versions('1.12.0', '1.11.0'))
    expect(await later.run(db, at('2027-12-02', '20:00'))).toBe(0)
    expect(await later.run(db, at('2027-12-03', '18:00'))).toBe(1)
  })

  it('goes out again when Resend had no room, and not to an address nobody confirmed', async () => {
    const { db } = follower()
    const now = versions('1.10.0', '1.9.0')
    expect(await outbox(() => 'stop', now).run(db, evening)).toBe(0)
    expect(await outbox(undefined, now).run(db, at('2027-12-02', '18:00'))).toBe(1)
    expect(dueChangelogMails(follower(false).db, now, evening)).toEqual([])
  })

  it('stops with its own link, which leaves the other mails alone', () => {
    const { db, mom } = follower()
    updateProfile(db, mom.id, { holidayMail: true })
    expect(stopMails(db, readMailToken(mailToken({ userId: mom.id, createdAt: mom.createdAt.getTime(), kind: 'changelog' }, secret), secret)!)).toBe(true)
    expect(db.select().from(users).where(eq(users.id, mom.id)).get()).toMatchObject({ changelogMailedTo: null, holidayMail: 'on' })
    expect(dueChangelogMails(db, versions('1.10.0'), evening)).toEqual([])
  })

  it('leads an English reader to the English page', () => {
    expect(changelogMail({ user: { displayName: 'Mom', locale: 'en' }, releases: versions('1.10.0') }, { site, unsubscribe: 'x' }).html).toContain(`${site}/en/changelog#v1.10.0`)
  })
})

describe('the words of a mail', () => {
  const user = { id: 1, email: 'x@example.test', displayName: 'Mom\nBcc: x', locale: 'en' as const, createdAt: noon }
  const links = { site, unsubscribe: `${site}/en/mail/x` }

  it('are in the reader\'s language, with nothing of theirs read as markup or as a header', () => {
    const wishes = Array.from({ length: 23 }, (_, n) => ({ id: n + 1, title: `<b>${n}</b>`, price: { cents: 1250, currency: 'EUR' as const } }))
    const mail = updatesMail({ user, lists: [{ token: 't', title: 'Xmas', owners: ['Lot\nte'], wishes }] }, links)
    expect(mail.subject).toBe('New wishes from Lot te')
    expect(mail.html).toContain('Lot te added 23 wishes')
    expect(mail.html).toContain(`${site}/en/l/t#wish-1`)
    expect(mail.html).not.toContain('<b>')
    expect(mail.html).toContain('and 3 more wishes')
    expect(mail.text).toContain('€12.50')
    expect(mail.text).toContain(links.unsubscribe)
  })

  it('put two lists of one person under one heading', () => {
    const wish = (id: number) => ({ id, title: `W${id}`, price: null })
    const mail = updatesMail({ user: { ...user, locale: 'nl' }, lists: [{ token: 'a', title: 'A', owners: ['Lotte'], wishes: [wish(1)] }, { token: 'b', title: 'B', owners: ['Lotte'], wishes: [wish(2)] }] }, links)
    expect(mail.text.match(/Lotte voegde 2 wensen toe/g)).toHaveLength(1)
    expect(updatesMail({ user: { ...user, locale: 'nl' }, lists: [{ token: 'a', title: 'A', owners: ['Lotte', 'Art'], wishes: [wish(1)] }] }, links).text).toContain('Lotte en Art voegden 1 wens toe')
  })

  it('of the reminder lead to the reader\'s lists', () => {
    expect(holidayMail(user, links).html).toContain(`href="${site}/en/lists"`)
  })
})

import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { notices, received, users } from '../server/db/schema'
import { remindOfGifts } from '../server/domain/gift-reminders'
import { noticesMail } from '../server/domain/mails'
import { dueNoticeMails, noticeMailSent } from '../server/domain/notice-mail'
import { countUnseen, listNotices } from '../server/domain/notices'
import { addReceived, changeReceived, deleteReceived } from '../server/domain/received'
import { deleteUser } from '../server/domain/users'
import { receivedInput } from '../shared/schemas/input'
import { monthBefore } from '../shared/utils/day'
import { addUser, makeDb } from './helpers'

const at = (day: string, time = '10:00') => new Date(`${day}T${time}:00Z`)

function setup(useBy: string | null = '2027-06-30', written = '2026-12-28') {
  const db = makeDb()
  const [art, mom] = [addUser(db, 'art'), addUser(db, 'mom')]
  const { id } = addReceived(db, art.id, receivedInput.parse({ title: 'Boekenbon', from: 'Oma', useBy }), at(written))
  const run = (day: string) => remindOfGifts(db, at(day))
  const told = () => listNotices(db, art.id).map(notice => [notice.kind, notice.title, notice.gift?.useBy])
  return { db, art, mom, id, run, told }
}

describe('a month before', () => {
  it('is the same day a month earlier, or the last one of a shorter month', () => {
    expect(['2027-06-30', '2027-01-15', '2027-03-31', '2028-03-30', '2027-12-31', '2027-07-31'].map(monthBefore))
      .toEqual(['2027-05-30', '2026-12-15', '2027-02-28', '2028-02-29', '2027-11-30', '2027-06-30'])
  })
})

describe('a reminder to use a gift', () => {
  it('comes once, from a month before the last day, to whoever got it', () => {
    const { db, art, mom, id, run, told } = setup()
    expect(run('2027-05-29')).toBe(0)
    expect(told()).toEqual([])
    expect(run('2027-05-30')).toBe(1)
    expect(run('2027-05-30')).toBe(0)
    expect(run('2027-06-10')).toBe(0)
    expect(told()).toEqual([['gift_expires', 'Boekenbon', '2027-06-30']])
    expect(listNotices(db, art.id)[0]).toMatchObject({ actor: '', actorId: 0, picture: null, token: null, gift: { id } })
    expect([countUnseen(db, art.id), countUnseen(db, mom.id)]).toEqual([1, 0])
  })

  it('still comes when the site was down on the day itself, but not once the day has passed', () => {
    expect(setup().run('2027-06-30')).toBe(1)
    expect(setup().run('2027-07-01')).toBe(0)
  })

  it('goes once the day has passed', () => {
    const { run, told } = setup()
    run('2027-05-30')
    run('2027-06-30')
    expect(told()).toHaveLength(1)
    run('2027-07-01')
    expect(told()).toEqual([])
  })

  it('is not for what is used, has no day, or was written down less than a month before', () => {
    const used = setup()
    changeReceived(used.db, used.art.id, used.id, { used: true })
    expect(used.run('2027-06-01')).toBe(0)
    expect(setup(null).run('2027-06-01')).toBe(0)
    const late = setup('2027-01-10')
    expect(late.run('2026-12-28')).toBe(0)
    expect(late.run('2027-01-05')).toBe(0)
  })

  it('goes when the gift is used, gets another day or is deleted', () => {
    for (const change of [{ used: true }, { useBy: null }, { useBy: '2027-12-31' }]) {
      const { db, art, id, run, told } = setup()
      run('2027-05-30')
      changeReceived(db, art.id, id, change, at('2027-06-01'))
      expect(told()).toEqual([])
      expect(run('2027-06-02')).toBe(0)
    }
    const { db, art, id, run, told } = setup()
    run('2027-05-30')
    deleteReceived(db, art.id, id)
    expect(told()).toEqual([])
    expect(db.select().from(notices).all()).toEqual([])
  })

  it('stays when something else about the gift changes, and comes again for a later day', () => {
    const { db, art, id, run, told } = setup()
    run('2027-05-30')
    changeReceived(db, art.id, id, { from: 'Tante An', useBy: '2027-06-30' }, at('2027-06-01'))
    expect(told()).toHaveLength(1)
    changeReceived(db, art.id, id, { useBy: '2027-12-31' }, at('2027-06-02'))
    expect(run('2027-11-30')).toBe(1)
    expect(told()).toEqual([['gift_expires', 'Boekenbon', '2027-12-31']])
  })

  it('is in the evening mail while nobody read it, in the language of the account', () => {
    const { db, art, id, run } = setup()
    db.update(users).set({ emailConfirmedAt: at('2026-12-28') }).where(eq(users.id, art.id)).run()
    run('2027-05-30')
    db.update(notices).set({ createdAt: at('2027-05-30') }).run()
    const [news] = dueNoticeMails(db, at('2027-05-30', '18:30'))
    const mail = noticesMail(news!, { site: 'https://pakske.example', unsubscribe: 'x' })
    expect(mail.subject).toBe('Gebruik “Boekenbon” op tijd: dat kan nog tot en met 30 juni.')
    expect(mail.html).toContain(`href="https://pakske.example/received#gift-${id}"`)
    noticeMailSent(db, news!, at('2027-05-30', '18:30'))
    expect(dueNoticeMails(db, at('2027-05-31', '18:30'))).toEqual([])
  })

  it('goes with the account', () => {
    const { db, art, run } = setup()
    run('2027-05-30')
    deleteUser(db, art.id)
    expect([db.select().from(notices).all(), db.select().from(received).all()]).toEqual([[], []])
  })
})

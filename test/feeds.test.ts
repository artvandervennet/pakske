import { readFileSync } from 'node:fs'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { lists, listWishes } from '../server/db/schema'
import { getListFeed, listFeedXml } from '../server/domain/list-feed'
import { deleteList, relinkList } from '../server/domain/lists'
import { addNote } from '../server/domain/notes'
import { setPurchase } from '../server/domain/purchases'
import { addSection } from '../server/domain/sections'
import { addWish, deleteWish, updateWish } from '../server/domain/wishes'
import dates from '../shared/data/release-dates.json'
import { wishInput, wishPatchInput } from '../shared/schemas/input'
import { changelogFeedXml, inline, parseChangelog } from '../shared/utils/changelog'
import { rssXml } from '../shared/utils/rss'
import { xmlEscape } from '../shared/utils/xml'
import { addList, addUser, addWishTo, makeDb } from './helpers'

const origin = 'https://pakske.example'

describe('text on its way into XML', () => {
  it('escapes what would be read as markup', () => {
    expect(xmlEscape(`Tom & Jerry <b> "x" 'y'`)).toBe('Tom &amp; Jerry &lt;b&gt; &quot;x&quot; &#39;y&#39;')
  })

  it('drops the characters XML does not allow, and keeps line ends and emoji', () => {
    expect(xmlEscape('a\u0000b\u0008c\u001Fd￾e\uD800f')).toBe('abcdef')
    expect(xmlEscape('lijn\n\ttwee 🎁 é')).toBe('lijn\n\ttwee 🎁 é')
  })
})

describe('a list\'s feed', () => {
  function setup() {
    const db = makeDb()
    const art = addUser(db, 'art')
    const mom = addUser(db, 'mom')
    const token = addList(db, art.id, 'Verjaardag <Art> & co')
    const games = addSection(db, art.id, token, { title: 'Games' })
    const book = addWishTo(db, art.id, token, 'Boek', null)
    const game = addWish(db, art.id, token, wishInput.parse({ title: 'Spel ]]> & <meer>', description: 'Regel één\nRegel twee', urls: ['https://shop.example/spel?a=1&b=2'], quantity: 1 }), games.id)
    // The two came a moment apart, whatever the clock said while this ran.
    const listId = db.select({ id: lists.id }).from(lists).where(eq(lists.token, token)).get()!.id
    db.update(listWishes).set({ addedAt: new Date('2026-12-01T10:00:00Z') }).where(eq(listWishes.wishId, book.id)).run()
    db.update(listWishes).set({ addedAt: new Date('2026-12-02T10:00:00Z') }).where(eq(listWishes.wishId, game.id)).run()
    const xml = (locale: 'nl' | 'en' = 'nl') => listFeedXml(getListFeed(db, token)!, origin, locale)
    return { db, art, mom, token, book, game, listId, xml }
  }

  it('says what a wish costs, the way the feed\'s language writes money', () => {
    const { db, art, token, book, xml } = setup()
    updateWish(db, art.id, token, book.id, wishPatchInput.parse({ price: { cents: 1250, currency: 'EUR' } }))
    expect(xml('nl')).toMatch(/&lt;p&gt;\u20AC\s12,50&lt;\/p&gt;/)
    expect(xml('en')).toContain('&lt;p&gt;\u20AC12.50&lt;/p&gt;')
  })

  it('has the wishes on the list, the one that came last first, each with its place on the page', () => {
    const { token, book, game, xml } = setup()
    const feed = xml()
    expect([...feed.matchAll(/<item>\s*<title>(.*?)<\/title>/g)].map(match => match[1])).toEqual(['Spel ]]&gt; &amp; &lt;meer&gt;', 'Boek'])
    expect(feed).toContain('<title>Verjaardag &lt;Art&gt; &amp; co</title>')
    expect(feed).toContain(`<link>${origin}/l/${token}#wish-${game.id}</link>`)
    expect(feed).toContain(`<guid isPermaLink="false">wish-${book.id}</guid>`)
    expect(feed).toContain('<pubDate>Wed, 02 Dec 2026 10:00:00 GMT</pubDate>')
    expect(feed).toContain('<lastBuildDate>Wed, 02 Dec 2026 10:00:00 GMT</lastBuildDate>')
    expect(feed).toContain('<category>Games</category>')
    expect(feed).toContain('&lt;p&gt;Regel één&lt;br&gt;Regel twee&lt;/p&gt;')
    expect(feed).toContain('href=&quot;https://shop.example/spel?a=1&amp;amp;b=2&quot;')
    expect(feed).toContain(`<atom:link href="${origin}/l/${token}/feed.xml" rel="self"`)
  })

  it('points to the English page from the English feed', () => {
    const { token, xml } = setup()
    expect(xml('en')).toContain(`<link>${origin}/en/l/${token}</link>`)
    expect(xml('en')).toContain('<language>en-GB</language>')
    expect(xml()).toContain('<language>nl-BE</language>')
  })

  it('is byte for byte the same whatever anyone gives or writes', () => {
    const { db, mom, token, book, game, xml } = setup()
    const before = xml()
    setPurchase(db, token, game.id, mom.id, 1)
    setPurchase(db, token, book.id, mom.id, 2, true)
    addNote(db, token, game.id, mom.id, 'geheimpje')
    expect(xml()).toBe(before)
    expect(before).not.toMatch(/Mom|geheimpje/)
  })

  it('loses a wish that is taken off the list', () => {
    const { db, art, token, game, xml } = setup()
    deleteWish(db, art.id, token, game.id)
    expect(xml()).not.toContain('Spel')
    expect(xml()).toContain('Boek')
  })

  it('is gone with a deleted list, and at an address from before a new link', () => {
    const { db, art, token } = setup()
    const now = relinkList(db, art.id, token).token
    expect(getListFeed(db, token)).toBeUndefined()
    expect(getListFeed(db, now)).toBeDefined()
    deleteList(db, art.id, now)
    expect(getListFeed(db, now)).toBeUndefined()
    expect(getListFeed(db, 'JpCenY6Oea7uXrqEHNWwKQ')).toBeUndefined()
  })
})

describe('the changelog', () => {
  const releases = parseChangelog(readFileSync('CHANGELOG.md', 'utf8'), dates)

  it('reads every release in CHANGELOG.md, each with its day and at least one line', () => {
    const versions = [...readFileSync('CHANGELOG.md', 'utf8').matchAll(/^## (\d+\.\d+\.\d+)/gm)].map(match => match[1])
    expect(versions.length).toBeGreaterThan(5)
    expect(releases.map(release => release.version)).toEqual(versions)
    for (const release of releases) {
      expect(release.date, release.version).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(release.features.length + release.fixes.length + release.other.length, release.version).toBeGreaterThan(0)
    }
  })

  it('tells what was added from what was fixed, and leaves the commit out', () => {
    const release = releases.find(one => one.version === '1.1.0')!
    expect(release.features).toHaveLength(1)
    expect(release.features[0]).toMatch(/^The home page tells a visitor/)
    expect(release.fixes).toHaveLength(2)
    expect(release.fixes[0]).toMatch(/^Let search engines fetch the sitemap\./)
    expect(releases.find(one => one.version === '1.0.1')).toMatchObject({ date: '2026-11-30', other: ['chore: use Gesso 1.10.0', 'Say that the site needs JavaScript when a browser has it off', 'Write a changelog with every release'] })
    expect(releases.at(-1)).toMatchObject({ version: '1.0.0', date: '2026-11-27', other: ['The first release.'] })
  })

  it('keeps an entry of more than one line together', () => {
    const [release] = parseChangelog('## 2.0.0\n\n### Minor Changes\n\n- abc1234: One\n  and the rest.\n\n  A second paragraph.\n- def5678: Two\n', { '2.0.0': '2027-01-01' })
    expect(release).toMatchObject({ date: '2027-01-01', features: ['One and the rest. A second paragraph.', 'Two'] })
  })

  it('shows code and addresses as what they are', () => {
    expect(inline('Use `light-dark()`. What changed: https://example.org/a_b.md.')).toEqual([
      { kind: 'text', text: 'Use ' },
      { kind: 'code', text: 'light-dark()' },
      { kind: 'text', text: '. What changed: ' },
      { kind: 'link', text: 'https://example.org/a_b.md', href: 'https://example.org/a_b.md' },
      { kind: 'text', text: '.' },
    ])
  })

  it('has one feed item for every release', () => {
    const feed = changelogFeedXml(releases, origin, 'en')
    expect(feed.match(/<item>/g)).toHaveLength(releases.length)
    expect(feed).toContain(`<link>${origin}/en/changelog#v1.2.1</link>`)
    expect(feed).toContain('<guid isPermaLink="false">release-1.2.1</guid>')
    expect(feed).toContain('<pubDate>Thu, 03 Dec 2026 12:00:00 GMT</pubDate>')
    expect(feed).toContain('&lt;h3&gt;Fixed&lt;/h3&gt;')
    expect(changelogFeedXml(releases, origin, 'nl')).toContain(`<link>${origin}/changelog</link>`)
  })
})

describe('a feed', () => {
  it('says nothing about when it was fetched', () => {
    const feed = { title: 'T', link: origin, description: 'D', language: 'nl-BE', self: `${origin}/feed.xml`, items: [] }
    expect(rssXml(feed)).toBe(rssXml(feed))
    expect(rssXml(feed)).not.toContain('lastBuildDate')
  })
})

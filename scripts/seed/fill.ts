// The example data itself. It goes in through the same functions the site uses, so it can't hold
// anything the site would have refused, with a clock that is set back so not everything happened today.

import { count } from 'drizzle-orm'
import type { Db } from '../../server/db/client'
import { lists, users, wishes } from '../../server/db/schema'
import { followList } from '../../server/domain/follows'
import { acceptFriendLink, askFriend, makeFriendLink, setShownTo } from '../../server/domain/friends'
import { addIdea, setIdeaGiving } from '../../server/domain/ideas'
import { acceptInvite, createInvite } from '../../server/domain/invites'
import { changeList, createList, listOwnedLists } from '../../server/domain/lists'
import { sendMessage } from '../../server/domain/messages'
import { addNote } from '../../server/domain/notes'
import { addOwnGift } from '../../server/domain/own-gifts'
import { deliverGifts, markReceived, setInHand, setPurchase } from '../../server/domain/purchases'
import { addReceived } from '../../server/domain/received'
import { createGroup, drawNames, joinGroup } from '../../server/domain/santa'
import { addSection } from '../../server/domain/sections'
import { addToFindName } from '../../server/domain/to-find'
import { createUser, updateProfile } from '../../server/domain/users'
import { rememberList } from '../../server/domain/visits'
import { addWish, setWishImage, updateWish } from '../../server/domain/wishes'
import { ideaInput, inviteInput, receivedInput, wishInput, wishPatchInput } from '../../shared/schemas/input'
import { dayOf } from '../../shared/utils/day'

const person = (key: string, name: string) => ({ key, name, email: key === 'me' ? 'me@vandervennet.art' : `me+${key}@vandervennet.art` })

/** The first one is who you log in as. */
export const PEOPLE = [
  person('me', 'Art'),
  person('lotte', 'Lotte'),
  person('griet', 'Griet'),
  person('mom', 'Mama'),
  person('dad', 'Papa'),
  person('bram', 'Bram'),
  person('noor', 'Noor'),
  person('oma', 'Oma Maria'),
  person('jonas', 'Jonas De Smedt'),
  person('fatima', 'Fatima El Amrani'),
  person('wout', 'Wout'),
  person('emily', 'Emily Carter'),
  person('tuur', 'Tuur'),
  person('sofie', 'Sofie Van den Broeck-Vandenberghe'),
]

interface ExampleList {
  owner: string
  title: string
  note?: string
  daysAgo: number
  /** A line is `title | price | quantity | picture | description`; one that starts with # is a section. */
  wishes: string
}

const LISTS: ExampleList[] = [
  {
    owner: 'me', title: 'Verjaardag', daysAgo: 70, note: 'Alles mag tweedehands, graag zelfs. Kleren in maat M.',
    wishes: `
      Hoofdtelefoon met ruisonderdrukking | 249 | 1 | headphones | Liefst zwart, voor op de trein.
      Gietijzeren pan, 28 cm | 64.95 | 1 | pan | Werkt ook op inductie.
      Bouwstenen, een grote doos | 59.99 | 1 | bricks
      Koffiebonen van een brander uit de buurt | 14.5 | 4 | | Voor espresso, niet te donker gebrand.
      Kookboek met groenten | 34.99 | 1 | books
      Wollen sokken | 12 | 6
      Bon voor de cinema | | *
      Bureaulamp | 45 | 1 | lamp
      Een avond babysitten | | 3 | | Kost niets en is het mooiste cadeau.
      Schroevendraaierset | 29.95 | 1`,
  },
  {
    owner: 'me', title: 'Kerst', daysAgo: 40,
    wishes: `
      Grote kamerplant | 39.5 | 1 | plant | Een gatenplant of iets anders dat weinig licht nodig heeft.
      Bordspel voor twee | 32 | 1
      Mokken met een raar oor | 18.75 | 2 | mug
      Rugzak voor een weekend | 119 | 1 | rucksack | Rond de 40 liter, met een regenhoes.
      Koekjes, zelfgebakken | | * | cookies
      Sjaal | 28 | 1 | scarf`,
  },
  {
    owner: 'me', title: 'Ooit', daysAgo: 200, note: 'Geen haast. Dit is vooral om het zelf niet te vergeten.',
    wishes: `
      Elektrische piano | 649 | 1
      Kajak | 899 | 1 | | Opblaasbaar mag ook.
      Weekend in de Ardennen | 220 | 1`,
  },
  {
    owner: 'lotte', title: 'Kerst', daysAgo: 45, note: 'Ik verhuis in de lente, dus liever niets groots.',
    wishes: `
      Bouwset van een botanische tuin | 49.99 | 1 | lego
      Gebreide sjaal | 35 | 1 | scarf | Geen wol, dat prikt. Katoen of alpaca wel.
      Mok met een gitaar als oor | 16.95 | 1 | mug
      Theelichtjes | 6.5 | 5
      Roman van een Vlaamse schrijver | 24.99 | 1 | books
      Yogamat | 39 | 1
      Concertticket | 55 | 2 | | Eender welk concert, als jij meegaat.
      Doos pralines | 22 | 1
      Donatie aan het dierenasiel | 25 | *`,
  },
  {
    owner: 'lotte', title: 'Nieuw huis', daysAgo: 90, note: 'Samen met Bram. We zoeken alles voor een klein appartement met een groot terras.',
    wishes: `
      # Keuken
      Gietijzeren braadpan | 89 | 1 | pan
      Borden, diep | 8.95 | 8
      Borden, plat | 8.95 | 8
      Wijnglazen | 6.5 | 6
      Koksmes | 75 | 1 | | Van een merk dat je kunt laten slijpen.
      Snijplank van hout | 32 | 1
      Theedoeken | 5.95 | 6
      # Woonkamer
      Staande lamp | 129 | 1 | lamp
      Plaid | 45 | 1
      Kamerplant | 24.5 | 3 | plant
      Kussens | 19.95 | 4
      # Terras
      Buitenlichtjes op zonne-energie | 29.99 | 2
      Kruidenbak | 34 | 1
      Klapstoelen | 39 | 4
      # Geen idee waar
      Gereedschapskist | 59 | 1
      Bijdrage voor de verfborstels | 10 | *`,
  },
  {
    owner: 'griet', title: 'Verlanglijst', daysAgo: 120,
    wishes: `
      Loopschoenen | 139.95 | 1 | | Maat 39, neutraal.
      Sporthorloge | 199 | 1
      Drinkbus | 24.95 | 1
      Hoofdlamp | 34.99 | 1
      Inschrijving voor de halve marathon | 42 | 1
      Rugzak om mee te lopen | 85 | 1 | rucksack
      Energierepen | 2.4 | 20
      Sportsokken | 14 | 3`,
  },
  {
    owner: 'griet', title: 'Voor de kinderen', daysAgo: 60, note: 'Mila wordt 6, Otis is 3.',
    wishes: `
      # Mila
      Boekentas | 44.95 | 1 | schoolbag | Niet roze.
      Bouwstenen | 29.99 | 2 | bricks
      Prentenboeken | 15.99 | 3 | books
      Fietshelm | 39.95 | 1
      Rolschaatsen | 54 | 1 | | Maat 30-33.
      # Otis
      Houten trein | 36.5 | 1
      Puzzel met dieren | 12.99 | 1
      Regenlaarzen | 22.95 | 1 | | Maat 25.
      Badspeelgoed | 9.99 | 2`,
  },
  {
    owner: 'mom', title: 'Ideetjes', daysAgo: 150, note: 'Jullie moeten niets kopen, een bezoek is ook goed!',
    wishes: `
      Orchidee | 18 | 1 | plant
      Thriller | 22.99 | 2 | books
      Handcrème | 11.5 | 1
      Foto van de kleinkinderen in een kader | 25 | 1
      Dagje naar zee | | 1
      Sjaal, blauw | 30 | 1 | scarf`,
  },
  {
    owner: 'dad', title: 'Lijst van papa', daysAgo: 30,
    wishes: `
      Snoeischaar | 48.5 | 1
      Werkhandschoenen | 9.95 | 3
      Fles whisky | 52 | 1 | | Niet te turfachtig, vraag het gerust in de winkel.
      Leeslamp | 65 | 1 | lamp
      Wandelkaart van de Hoge Venen | 14.95 | 1`,
  },
  {
    owner: 'bram', title: 'Verjaardag Bram', daysAgo: 25,
    wishes: `
      Koptelefoon | 89.99 | 1 | headphones
      Strategiespel | 54.95 | 1
      Barbecuetang | 17.5 | 1
      Bierpakket | 29 | 1
      Fietslichten | 34.95 | 1`,
  },
  {
    owner: 'noor', title: 'Studentenkamer', daysAgo: 100,
    wishes: `
      Waterkoker | 29.99 | 1
      Mokken | 7.5 | 4 | mug
      Plantje dat niet doodgaat | 9.95 | 1 | plant
      Nachtlampje | 19.95 | 1 | lamp
      Pan | 24.95 | 1 | pan
      Treintickets | 12 | *`,
  },
  {
    owner: 'oma', title: 'Kerstmis', daysAgo: 20,
    wishes: `
      Pantoffels, maat 38 | 24.95 | 1
      Kruiswoordraadsels | 4.95 | 3
      Koekjes | | * | cookies`,
  },
  { owner: 'jonas', title: 'Kleine dingen', daysAgo: 15, wishes: `
      Stoofpotkruiden | 5.5 | 3
      Dikke roman | 26.5 | 1 | books` },
  {
    owner: 'fatima', title: 'Babylijst', daysAgo: 50, note: 'Uitgerekend in de lente. Tweedehands is heel welkom.',
    wishes: `
      Draagzak | 129 | 1
      Slaapzak | 34.95 | 2
      Hydrofieldoeken | 3.95 | 12
      Mobiel voor boven het bed | 27.5 | 1
      Voorleesboekjes | 8.95 | 5 | books
      Badje | 24.95 | 1
      Luiers, maat 2 | 18.99 | *
      Nachtlampje | 32 | 1 | lamp`,
  },
  {
    owner: 'emily', title: 'Christmas wishes', daysAgo: 35, note: 'Shipping to Bristol takes about a week.',
    wishes: `
      Knitted scarf | 40 | 1 | scarf
      Belgian chocolate | 15 | 4
      Film for my camera | 13.5 | 3
      A good novel | 12.99 | 1 | books`,
  },
  { owner: 'tuur', title: 'Verlanglijst', daysAgo: 10, wishes: '' },
  {
    owner: 'sofie', title: 'Dertig worden, een lijst met een lange titel om te zien wat er dan gebeurt', daysAgo: 28,
    wishes: `
      Reisgids | 21.99 | 1 | books
      Een wens met een heel lange naam, omdat iemand de hele omschrijving uit de webwinkel in het veld voor de titel plakte | 74.5 | 1
      Weekendtas | 95 | 1 | schoolbag`,
  },
]

const FRIENDS: [string, string[]][] = [
  ['me', ['lotte', 'griet', 'mom', 'dad', 'bram', 'noor', 'oma', 'jonas', 'fatima', 'emily']],
  ['lotte', ['griet', 'mom', 'dad', 'bram', 'noor', 'oma']],
  ['griet', ['mom', 'dad', 'bram', 'noor', 'oma', 'wout']],
  ['mom', ['dad', 'noor', 'oma', 'bram']],
  ['jonas', ['fatima', 'bram', 'wout']],
]

const NOTES = [
  'Ik heb er een gezien in de winkel in de Kapellestraat, daar was het goedkoper.',
  'Zullen we dit samen doen? Dan nemen we het betere model.',
  'Ik heb het bonnetje nog, ruilen kan tot eind volgende maand.',
  'Let op: er bestaan twee maten van.',
]

const DAY = 24 * 60 * 60 * 1000

/** The same row of numbers every time, so two copies of the site look alike. */
function dice(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return seed / 2147483648
  }
}

/** Runs `work` with the clock set back: the domain functions write the moment themselves. */
function daysAgo<T>(days: number, work: () => T): T {
  const Real = globalThis.Date
  const back = Real.now() - days * DAY
  globalThis.Date = class extends Real {
    constructor(...given: unknown[]) {
      super(...(given.length ? given : [back]) as [number])
    }

    static override now() {
      return back
    }
  } as DateConstructor
  try {
    return work()
  }
  finally {
    globalThis.Date = Real
  }
}

export interface FillOptions {
  /** The Firebase account of each person, by key. */
  uids: Record<string, string>
  /** Saves one of the example pictures as an upload and says under which name. */
  picture: (name: string) => string
}

export function fill(db: Db, { uids, picture }: FillOptions) {
  const roll = dice(20)
  const id: Record<string, number> = {}
  const day = (ahead: number) => dayOf(new Date(Date.now() + ahead * DAY))

  PEOPLE.forEach(({ key, name, email }, index) => {
    id[key] = daysAgo(240 - index * 4, () => createUser(db, {
      email,
      displayName: name,
      passwordHash: null,
      firebaseUid: uids[key]!,
      // Only the first address gets the site's own mails: the others are nobody's.
      emailConfirmedAt: key === 'me' ? new Date() : null,
    }, { locale: key === 'emily' ? 'en' : 'nl' })).id
  })
  updateProfile(db, id.emily!, { currency: 'GBP' })
  updateProfile(db, id.jonas!, { anonymousDefault: true })

  const made = new Map<string, { token: string, owner: string, wishes: { id: number, title: string, quantity: number | null, daysAgo: number }[] }>()
  for (const [index, list] of LISTS.entries()) {
    const owner = id[list.owner]!
    // Everyone starts with one empty list, which their first one here takes over.
    const first = LISTS.findIndex(other => other.owner === list.owner) === index
    const token = first
      ? listOwnedLists(db, owner)[0]!.token
      : daysAgo(list.daysAgo, () => createList(db, owner, list.title)).token
    changeList(db, owner, token, { title: list.title, note: list.note ?? null })

    const entry: { token: string, owner: string, wishes: { id: number, title: string, quantity: number | null, daysAgo: number }[] } = { token, owner: list.owner, wishes: [] }
    const lines = list.wishes.split('\n').map(line => line.trim()).filter(Boolean)
    let section: number | undefined
    lines.forEach((line, position) => {
      if (line.startsWith('# ')) {
        section = addSection(db, owner, token, { title: line.slice(2) }).id
        return
      }
      const [title, price, quantity, image, description] = line.split('|').map(part => part.trim())
      // The later ones on a list were added later, the last one a few days ago.
      const when = Math.max(2, list.daysAgo * (1 - (position + 1) / (lines.length + 1)))
      daysAgo(when, () => {
        const wish = addWish(db, owner, token, wishInput.parse({
          title,
          description: description || null,
          quantity: quantity === '*' ? null : Number(quantity || 1),
          urls: price ? [`https://www.bol.com/nl/nl/s/?searchtext=${encodeURIComponent(title!)}`] : [],
        }), section)
        if (price) {
          const currency = list.owner === 'emily' ? 'GBP' : 'EUR'
          updateWish(db, owner, token, wish.id, wishPatchInput.parse({ price: { cents: Math.round(Number(price) * 100), currency } }))
        }
        if (image) setWishImage(db, owner, token, wish.id, picture(image))
        entry.wishes.push({ id: wish.id, title: title!, quantity: quantity === '*' ? null : Number(quantity || 1), daysAgo: when })
      })
    })
    made.set(`${list.owner}/${list.title}`, entry)
  }
  const listOf = (name: string) => made.get(name)!
  const wishOf = (name: string, title: string) => listOf(name).wishes.find(wish => wish.title === title)!

  const friendsOf = new Map<string, Set<string>>(PEOPLE.map(({ key }) => [key, new Set<string>()]))
  FRIENDS.forEach(([one, others], index) => others.forEach((other, position) => daysAgo(180 - index * 10 - position, () => {
    acceptFriendLink(db, id[other]!, makeFriendLink(db, id[one]!).token)
    friendsOf.get(one)!.add(other)
    friendsOf.get(other)!.add(one)
  })))

  daysAgo(80, () => acceptInvite(db, id.bram!, createInvite(db, id.lotte!, listOf('lotte/Nieuw huis').token, { kind: 'list' }).invite, null))

  for (const { token, owner } of made.values()) {
    daysAgo(9, () => setShownTo(db, id[owner]!, token, [...friendsOf.get(owner)!].map(key => id[key]!)))
  }
  const sofies = listOf('sofie/Dertig worden, een lijst met een lange titel om te zien wat er dan gebeurt').token
  daysAgo(6, () => rememberList(db, id.me!, sofies))
  daysAgo(3, () => askFriend(db, id.wout!, listOf('me/Verjaardag').token, id.me!))
  daysAgo(1, () => askFriend(db, id.sofie!, listOf('me/Kerst').token, id.me!))

  // Who gives what. Some of it is anonymous, bought already, or has a day.
  for (const { token, owner, wishes: theirs } of made.values()) {
    const givers = [...friendsOf.get(owner)!].filter(key => !(key === 'bram' && token === listOf('lotte/Nieuw huis').token))
    if (!givers.length) continue
    for (const wish of theirs) {
      if (roll() > 0.45) continue
      const giver = givers[Math.floor(roll() * givers.length)]!
      const some = wish.quantity === null || wish.quantity === 1 ? 1 : 1 + Math.floor(roll() * wish.quantity)
      const giveOn = roll() < 0.3 ? day(5 + Math.floor(roll() * 30)) : null
      daysAgo(wish.daysAgo * roll(), () => {
        setPurchase(db, token, wish.id, id[giver]!, some, roll() < 0.2 ? true : undefined, giveOn)
        if (roll() < 0.4) setInHand(db, wish.id, id[giver]!, true)
        if (roll() < 0.35) addNote(db, token, wish.id, id[giver]!, NOTES[Math.floor(roll() * NOTES.length)]!)
      })
    }
  }

  // Given already: the day has passed, so whoever got it sees it from whom.
  const mine = createList(db, id.me!, 'Vorig jaar').token
  for (const [title, giver] of [['Thermosfles', 'griet'], ['Puzzel van duizend stukken', 'mom'], ['Handschoenen', 'lotte']] as const) {
    daysAgo(30, () => {
      const wish = addWish(db, id.me!, mine, wishInput.parse({ title }))
      setPurchase(db, mine, wish.id, id[giver]!, 1, false, dayOf(new Date(Date.now() + 18 * DAY)))
    })
  }
  deliverGifts(db)
  daysAgo(12, () => markReceived(db, mine, addWish(db, id.me!, mine, wishInput.parse({ title: 'Regenjas' })).id, id.me!, 1))
  addReceived(db, id.me!, receivedInput.parse({ title: 'Cadeaubon voor de boekhandel', from: 'Tante Rita', receivedOn: day(-25), useBy: day(20) }))
  addReceived(db, id.me!, receivedInput.parse({ title: 'Geld voor mijn verjaardag', from: 'Oma', receivedOn: day(-40), note: 'Een nieuwe fietstas van gekocht, en de rest opzijgezet voor de zomer.' }))

  const ideas = listOf('mom/Ideetjes').token
  addIdea(db, id.me!, ideas, ideaInput.parse({ title: 'Workshop bloemschikken', description: 'Vraag Griet of zij ook meedoet.' }))
  setIdeaGiving(db, id.me!, ideas, addIdea(db, id.me!, ideas, ideaInput.parse({ title: 'Theepot' })).id, true)
  addOwnGift(db, id.me!, { title: 'Fles wijn', forName: 'De buren', inHand: true })
  addOwnGift(db, id.me!, { title: 'Tekenset', forName: 'Mila', inHand: false })
  for (const name of ['Tante Rita', 'De postbode']) addToFindName(db, id.me!, name)

  // One wish on two people's lists, and one Art is still asked about.
  const shared = wishOf('griet/Voor de kinderen', 'Fietshelm')
  const share = (friends?: number[]) => createInvite(db, id.griet!, listOf('griet/Voor de kinderen').token, inviteInput.parse({
    kind: 'wishes', mode: 'linked', wishIds: [friends ? wishOf('griet/Voor de kinderen', 'Rolschaatsen').id : shared.id], friends,
  }))
  daysAgo(8, () => acceptInvite(db, id.mom!, share().invite, { list: ideas }))
  daysAgo(1, () => share([id.me!]))

  const birthday = listOf('me/Verjaardag').token
  const asked = daysAgo(5, () => sendMessage(db, id.noor!, birthday, 'Welke kleur heb je graag voor de sokken?'))
  daysAgo(4, () => sendMessage(db, id.me!, birthday, 'Donkerblauw of groen, liefst geen wit.', asked.thread))
  daysAgo(0.2, () => sendMessage(db, id.jonas!, birthday, 'Is de hoofdtelefoon met of zonder draad?'))
  const lottes = listOf('lotte/Kerst').token
  const question = daysAgo(3, () => sendMessage(db, id.me!, lottes, 'Heb je dat boek van vorige keer al gelezen?'))
  daysAgo(2, () => sendMessage(db, id.lotte!, lottes, 'Ja! Iets anders van dezelfde schrijver mag wel.', question.thread))

  const family = daysAgo(30, () => createGroup(db, id.mom!, 'Kerst bij oma', ideas)).token
  for (const [key, list] of [['me', 'me/Kerst'], ['lotte', 'lotte/Kerst'], ['griet', 'griet/Verlanglijst'], ['dad', 'dad/Lijst van papa'], ['noor', 'noor/Studentenkamer']] as const) {
    daysAgo(28, () => joinGroup(db, id[key]!, family, listOf(list).token))
  }
  daysAgo(25, () => drawNames(db, id.mom!, family))
  const colleagues = daysAgo(4, () => createGroup(db, id.me!, 'Nieuwjaar met collega’s', null)).token
  daysAgo(3, () => joinGroup(db, id.jonas!, colleagues, listOf('jonas/Kleine dingen').token))
  daysAgo(2, () => joinGroup(db, id.fatima!, colleagues, null))

  for (const name of ['lotte/Kerst', 'griet/Verlanglijst']) followList(db, id.me!, listOf(name).token)

  // A few lists Art opened, so the home page has an order.
  for (const [days, name] of [[4, 'me/Ooit'], [2, 'me/Kerst'], [0.1, 'me/Verjaardag']] as const) {
    daysAgo(days, () => rememberList(db, id.me!, listOf(name).token))
  }

  const total = (table: typeof users | typeof lists | typeof wishes) => db.select({ n: count() }).from(table).get()!.n
  return { people: total(users), lists: total(lists), wishes: total(wishes) }
}

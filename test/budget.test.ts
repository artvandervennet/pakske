import { describe, expect, it } from 'vitest'
import { fitOf, needsRates, priceIn, ratesIn, shownPrice, viewerCurrency, withinBudget, type Rates } from '../shared/utils/budget'
import { ratesKeeper } from '../server/utils/rates'

const FILE = `<?xml version="1.0" encoding="UTF-8"?>
<gesmes:Envelope xmlns:gesmes="http://www.gesmes.org/xml/2002-08-01" xmlns="http://www.ecb.int/vocabulary/2002-08-01/eurofxref">
	<gesmes:subject>Reference rates</gesmes:subject>
	<Cube>
		<Cube time='2026-12-04'>
			<Cube currency='USD' rate='1.0801'/>
			<Cube currency='JPY' rate='173.95'/>
			<Cube currency='GBP' rate='0.83413'/>
			<Cube currency='XXX' rate='0'/>
		</Cube>
	</Cube>
</gesmes:Envelope>`

const rates: Rates = { date: '2026-12-04', perEuro: { USD: 1.0801, JPY: 173.95, GBP: 0.83413 } }
const eur = (cents: number) => ({ cents, currency: 'EUR' })

describe('the bank\'s file of rates', () => {
  it('gives the day and every currency\'s rate', () => {
    expect(ratesIn(FILE)).toEqual(rates)
  })

  it('is nothing when the text is something else', () => {
    expect(ratesIn('')).toBeNull()
    expect(ratesIn('<html><body>Service unavailable</body></html>')).toBeNull()
    expect(ratesIn('<Cube><Cube time=\'2026-12-04\'></Cube></Cube>')).toBeNull()
  })
})

const usd = (cents: number) => ({ cents, currency: 'USD' })

describe('the currency a person sees prices in', () => {
  it('is the one their account names, and euro without one', () => {
    expect(viewerCurrency('USD')).toBe('USD')
    expect(viewerCurrency(undefined)).toBe('EUR')
    expect(viewerCurrency(null)).toBe('EUR')
    expect(viewerCurrency('XYZ')).toBe('EUR')
  })
})

describe('a price in another currency', () => {
  it('is the price itself in its own currency, with or without rates', () => {
    expect(priceIn(eur(4999), 'EUR', null)).toEqual(eur(4999))
    expect(priceIn(usd(4999), 'USD', null)).toEqual(usd(4999))
  })

  it('goes to euro by how much of the currency one euro is', () => {
    expect(priceIn(usd(1080), 'EUR', rates)).toEqual(eur(1000))
    expect(priceIn({ cents: 1000, currency: 'GBP' }, 'EUR', rates)).toEqual(eur(1199))
  })

  it('goes from euro, and from one currency to another through the euro', () => {
    expect(priceIn(eur(1000), 'USD', rates)).toEqual(usd(1080))
    expect(priceIn({ cents: 1000, currency: 'GBP' }, 'USD', rates)).toEqual(usd(1295))
  })

  it('counts a currency without cents in whole units', () => {
    expect(priceIn({ cents: 1740, currency: 'JPY' }, 'EUR', rates)).toEqual(eur(1000))
    expect(priceIn(eur(1000), 'JPY', rates)).toEqual({ cents: 1740, currency: 'JPY' })
  })

  it('is unknown for a currency without a rate, and without rates at all', () => {
    expect(priceIn({ cents: 1000, currency: 'BRL' }, 'EUR', rates)).toBeNull()
    expect(priceIn(eur(1000), 'BRL', rates)).toBeNull()
    expect(priceIn(usd(1000), 'EUR', null)).toBeNull()
  })
})

describe('a price as a person is shown it', () => {
  it('is in their currency, and says so when the wish has it in another', () => {
    expect(shownPrice(usd(1080), 'EUR', rates)).toEqual({ price: eur(1000), converted: true })
    expect(shownPrice(eur(1000), 'EUR', rates)).toEqual({ price: eur(1000), converted: false })
  })

  it('stays as it is when it can\'t be converted', () => {
    expect(shownPrice(usd(1080), 'EUR', null)).toEqual({ price: usd(1080), converted: false })
    expect(shownPrice({ cents: 1000, currency: 'BRL' }, 'EUR', rates)).toEqual({ price: { cents: 1000, currency: 'BRL' }, converted: false })
  })
})

describe('a wish against a budget', () => {
  it('fits up to and including the budget', () => {
    expect(fitOf(eur(2999), eur(3000), null)).toBe('fits')
    expect(fitOf(eur(3000), eur(3000), null)).toBe('fits')
    expect(fitOf(eur(3001), eur(3000), null)).toBe('over')
  })

  it('is compared in the budget\'s currency', () => {
    expect(fitOf(usd(3200), eur(3000), rates)).toBe('fits')
    expect(fitOf(usd(3300), eur(3000), rates)).toBe('over')
    expect(fitOf(eur(2700), usd(3000), rates)).toBe('fits')
    expect(fitOf(eur(2800), usd(3000), rates)).toBe('over')
  })

  it('is unknown without a price, or with one that can\'t be compared', () => {
    expect(fitOf(null, eur(3000), rates)).toBe('unknown')
    expect(fitOf(usd(100), eur(3000), null)).toBe('unknown')
  })

  it('needs rates only when a wish is priced in another currency than the person\'s', () => {
    expect(needsRates([{ price: null }, { price: eur(100) }], 'EUR')).toBe(false)
    expect(needsRates([{ price: eur(100) }, { price: usd(100) }], 'EUR')).toBe(true)
    expect(needsRates([{ price: eur(100) }], 'USD')).toBe(true)
  })
})

describe('the wishes a budget shows', () => {
  const wishes = [
    { id: 1, price: null },
    { id: 2, price: eur(5000) },
    { id: 3, price: eur(2500) },
    { id: 4, price: { cents: 1000, currency: 'BRL' } },
    { id: 5, price: usd(1080) },
  ]
  const ids = (shown: { wishes: { id: number }[] }) => shown.wishes.map(wish => wish.id)

  it('puts the ones that fit first, in their own order, then the ones without a known price', () => {
    const shown = withinBudget(wishes, eur(3000), rates)
    expect(ids(shown)).toEqual([3, 5, 1, 4])
    expect(shown.fits).toBe(2)
    expect(shown.unknown).toBe(2)
  })

  it('leaves out what costs more, unless it is kept', () => {
    expect(ids(withinBudget(wishes, eur(3000), rates, id => id === 2))).toEqual([3, 5, 1, 4, 2])
  })

  it('shows a wish in another currency among the unknown while there are no rates', () => {
    expect(ids(withinBudget(wishes, eur(3000), null))).toEqual([3, 1, 4, 5])
  })
})

describe('keeping the rates', () => {
  const HOUR = 60 * 60 * 1000

  it('waits for the bank the first time, and then answers from what it has', async () => {
    let asked = 0
    const useRates = ratesKeeper(async () => (asked++, FILE), () => 0)
    expect(await useRates()).toEqual(rates)
    expect(await useRates()).toEqual(rates)
    expect(asked).toBe(1)
  })

  it('asks once for everyone who comes at the same time', async () => {
    let asked = 0
    const useRates = ratesKeeper(async () => (asked++, FILE), () => 0)
    await Promise.all([useRates(), useRates(), useRates()])
    expect(asked).toBe(1)
  })

  it('asks again when the rates are old, and keeps them when the bank gives nothing', async () => {
    let now = 0
    let answer: () => Promise<string> = async () => FILE
    let asked = 0
    const useRates = ratesKeeper(() => (asked++, answer()), () => now)
    await useRates()
    now = 7 * HOUR
    answer = async () => { throw new Error('down') }
    expect(await useRates()).toEqual(rates)
    await Promise.resolve()
    expect(asked).toBe(2)
    // Left alone for an hour after that.
    now = 7.5 * HOUR
    await useRates()
    expect(asked).toBe(2)
    now = 8.5 * HOUR
    await useRates()
    expect(asked).toBe(3)
  })

  it('has nothing while the bank never answered, and tries again an hour later', async () => {
    let now = 0
    let asked = 0
    const useRates = ratesKeeper(async () => { asked++; throw new Error('down') }, () => now)
    expect(await useRates()).toBeNull()
    expect(await useRates()).toBeNull()
    expect(asked).toBe(1)
    now = 2 * HOUR
    expect(await useRates()).toBeNull()
    expect(asked).toBe(2)
  })
})

import { describe, expect, it } from 'vitest'
import { budgetStops, dearestOf, fitOf, needsRates, priceIn, ratesIn, readBudget, shownPrice, viewerCurrency, withinBudget, writeBudget, type Rates } from '../shared/utils/budget'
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
const upTo = (to: number, currency = 'EUR') => ({ from: null, to, currency })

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
    expect(fitOf(eur(2999), upTo(3000), null)).toBe('fits')
    expect(fitOf(eur(3000), upTo(3000), null)).toBe('fits')
    expect(fitOf(eur(3001), upTo(3000), null)).toBe('outside')
  })

  it('fits from the lowest price on, that price included', () => {
    const range = { from: 2000, to: 5000, currency: 'EUR' }
    expect([1999, 2000, 5000, 5001].map(cents => fitOf(eur(cents), range, null))).toEqual(['outside', 'fits', 'fits', 'outside'])
    expect(fitOf(eur(999999), { ...range, to: null }, null)).toBe('fits')
    expect(fitOf(null, range, null)).toBe('unknown')
  })

  it('is compared in the budget\'s currency', () => {
    expect(fitOf(usd(3200), upTo(3000), rates)).toBe('fits')
    expect(fitOf(usd(3300), upTo(3000), rates)).toBe('outside')
    expect(fitOf(eur(2700), upTo(3000, 'USD'), rates)).toBe('fits')
    expect(fitOf(eur(2800), upTo(3000, 'USD'), rates)).toBe('outside')
  })

  it('is unknown without a price, or with one that can\'t be compared', () => {
    expect(fitOf(null, upTo(3000), rates)).toBe('unknown')
    expect(fitOf(usd(100), upTo(3000), null)).toBe('unknown')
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
    const shown = withinBudget(wishes, upTo(3000), rates)
    expect(ids(shown)).toEqual([3, 5, 1, 4])
    expect(shown.fits).toBe(2)
    expect(shown.unknown).toBe(2)
  })

  it('leaves out what costs more, unless it is kept', () => {
    expect(ids(withinBudget(wishes, upTo(3000), rates, id => id === 2))).toEqual([3, 5, 1, 4, 2])
  })

  it('shows a wish in another currency among the unknown while there are no rates', () => {
    expect(ids(withinBudget(wishes, upTo(3000), null))).toEqual([3, 1, 4, 5])
  })
})

describe('a budget in an address', () => {
  it('reads one amount as the most, and two as a range', () => {
    expect(readBudget('30', 'EUR')).toEqual({ from: null, to: 3000 })
    expect(readBudget('12,50', 'EUR')).toEqual({ from: null, to: 1250 })
    expect(readBudget('20-50', 'EUR')).toEqual({ from: 2000, to: 5000 })
    expect(readBudget('50-20', 'EUR')).toEqual({ from: 2000, to: 5000 })
    expect(readBudget('20-', 'EUR')).toEqual({ from: 2000, to: null })
    expect(readBudget('-50', 'EUR')).toEqual({ from: null, to: 5000 })
  })

  it('is none when it says nothing it can read', () => {
    for (const bad of [undefined, null, '', '-', 'x', 'x-20', '1-2-3', ['20']]) expect(readBudget(bad, 'EUR'), String(bad)).toEqual({ from: null, to: null })
  })

  it('comes back as it was written', () => {
    for (const written of ['30', '12.5', '20-50', '20-']) expect(writeBudget(readBudget(written, 'EUR'), 'EUR')).toBe(written)
    expect(writeBudget({ from: null, to: null }, 'EUR')).toBeUndefined()
    expect(writeBudget({ from: null, to: 1500 }, 'JPY')).toBe('1500')
  })
})

describe('where a budget\'s thumbs stop', () => {
  const euros = (dearest: number, also: (number | null)[] = []) => budgetStops(dearest * 100, 'EUR', also).map(cents => cents / 100)

  it('is at round amounts, up to the first that covers the dearest wish', () => {
    expect(euros(49.99)).toEqual([0, 5, 10, 15, 20, 25, 30, 40, 50])
    expect(euros(50)).toEqual(euros(49.99))
    expect(euros(130).slice(-4)).toEqual([60, 75, 100, 150])
    expect(euros(3)).toEqual([0, 1, 2, 3])
    expect(euros(0.5)).toEqual([0, 1, 2])
  })

  it('stays a handful, whatever the prices or the currency', () => {
    expect(euros(1_000_000).length).toBeLessThan(60)
    expect(budgetStops(20_000, 'JPY').slice(0, 4)).toEqual([0, 500, 1000, 1500])
    expect(budgetStops(20_000, 'JPY').at(-1)).toBe(20_000)
  })

  it('takes in the amounts of an address, but not above its top', () => {
    expect(euros(49.99, [null, 1250])).toEqual([0, 5, 10, 12.5, 15, 20, 25, 30, 40, 50])
    expect(euros(49.99, [90000])).toEqual(euros(49.99))
  })

  it('looks at prices it can compare', () => {
    expect(dearestOf([{ price: eur(500) }, { price: usd(1080) }, { price: null }], 'EUR', rates)).toBe(1000)
    expect(dearestOf([{ price: { cents: 1, currency: 'BRL' } }], 'EUR', rates)).toBeNull()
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

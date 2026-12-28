import { describe, expect, it } from 'vitest'
import { currencySign, formatPrice, isCurrency, PRICE_MAX_CENTS, priceCents, priceText } from '../shared/utils/price'

// Intl puts a no-break space between the sign and the number; the tests read it as a space.
const plain = (text: string) => text.replace(/[  ]/g, ' ')

describe('an amount as a shop or an owner writes it', () => {
  it('takes a point or a comma for the cents', () => {
    expect(priceCents('49.99', 'EUR')).toBe(4999)
    expect(priceCents('49,99', 'EUR')).toBe(4999)
    expect(priceCents('49,9', 'EUR')).toBe(4990)
    expect(priceCents('49', 'EUR')).toBe(4900)
    expect(priceCents('0,5', 'EUR')).toBe(50)
  })

  it('takes the last of two marks for the cents, the other for the thousands', () => {
    expect(priceCents('1.299,00', 'EUR')).toBe(129900)
    expect(priceCents('1,299.00', 'EUR')).toBe(129900)
    expect(priceCents('1.234.567,89', 'EUR')).toBe(123456789)
  })

  it('reads one mark with three digits after it as thousands', () => {
    expect(priceCents('1.299', 'EUR')).toBe(129900)
    expect(priceCents('1,299', 'EUR')).toBe(129900)
    expect(priceCents('12.000.000', 'EUR')).toBeNull()
    expect(priceCents('2.000.000', 'EUR')).toBe(200000000)
  })

  it('rounds what a shop gives in more digits than the currency has', () => {
    expect(priceCents('49.9900', 'EUR')).toBe(4999)
    expect(priceCents('19.995', 'USD', { decimal: '.' })).toBe(2000)
  })

  it('takes a number as a shop’s data has it', () => {
    expect(priceCents(49.99, 'EUR')).toBe(4999)
    expect(priceCents(13, 'EUR')).toBe(1300)
    expect(priceCents(1299.5, 'EUR')).toBe(129950)
  })

  it('reads a point as the decimal mark when told so, as in a shop’s data', () => {
    expect(priceCents('1.299', 'EUR', { decimal: '.' })).toBe(130)
    expect(priceCents('1299.00', 'EUR', { decimal: '.' })).toBe(129900)
  })

  it('leaves out the sign or the code around the amount, and spaces', () => {
    expect(priceCents('€ 49,99', 'EUR')).toBe(4999)
    expect(priceCents('49,99 €', 'EUR')).toBe(4999)
    expect(priceCents('EUR 49,99', 'EUR')).toBe(4999)
    expect(priceCents(' 1 299,00 ', 'EUR')).toBe(129900)
    expect(priceCents('1 299,00', 'EUR')).toBe(129900)
  })

  it('has no cents in a currency without them', () => {
    expect(priceCents('1500', 'JPY')).toBe(1500)
    expect(priceCents('1,500', 'JPY')).toBe(1500)
    expect(priceCents(1500, 'JPY')).toBe(1500)
  })

  it('refuses what is no amount', () => {
    for (const text of ['', ' ', 'gratis', '-5', '4,9,9', '49,99,', '1e3', '.', ',5', '12 34,5x', 'NaN']) {
      expect(priceCents(text, 'EUR'), text).toBeNull()
    }
    expect(priceCents(-1, 'EUR')).toBeNull()
    expect(priceCents(Number.NaN, 'EUR')).toBeNull()
    expect(priceCents(Number.POSITIVE_INFINITY, 'EUR')).toBeNull()
  })

  it('refuses more than a wish’s price can be', () => {
    expect(priceCents('9999999,99', 'EUR')).toBe(PRICE_MAX_CENTS)
    expect(priceCents('10000000', 'EUR')).toBeNull()
  })

  it('refuses a currency that is none', () => {
    expect(priceCents('49,99', 'euro')).toBeNull()
    expect(priceCents('49,99', '')).toBeNull()
  })
})

describe('a currency’s code', () => {
  it('is three capitals', () => {
    expect(isCurrency('EUR')).toBe(true)
    expect(isCurrency('eur')).toBe(false)
    expect(isCurrency('EURO')).toBe(false)
    expect(isCurrency(49)).toBe(false)
  })
})

describe('a price as the page shows it', () => {
  it('is written the way the reader’s language writes money', () => {
    expect(plain(formatPrice({ cents: 4999, currency: 'EUR' }, 'nl'))).toBe('€ 49,99')
    expect(plain(formatPrice({ cents: 4999, currency: 'EUR' }, 'en'))).toBe('€49.99')
    expect(plain(formatPrice({ cents: 129900, currency: 'EUR' }, 'nl'))).toBe('€ 1.299,00')
    expect(plain(formatPrice({ cents: 1500, currency: 'JPY' }, 'en'))).toBe('¥1,500')
    expect(plain(formatPrice({ cents: 2000, currency: 'EUR' }, 'nl', { whole: true }))).toBe('€ 20')
    expect(plain(formatPrice({ cents: 1250, currency: 'EUR' }, 'nl', { whole: true }))).toBe('€ 12,50')
  })

  it('is the bare amount in the field an owner types in', () => {
    expect(priceText({ cents: 4999, currency: 'EUR' }, 'nl')).toBe('49,99')
    expect(priceText({ cents: 129900, currency: 'EUR' }, 'nl')).toBe('1299,00')
    expect(priceText({ cents: 4999, currency: 'EUR' }, 'en')).toBe('49.99')
    expect(priceText({ cents: 1500, currency: 'JPY' }, 'en')).toBe('1500')
  })

  it('reads back what the field shows', () => {
    for (const price of [{ cents: 4999, currency: 'EUR' }, { cents: 129900, currency: 'EUR' }, { cents: 5, currency: 'EUR' }, { cents: 1500, currency: 'JPY' }]) {
      for (const locale of ['nl', 'en']) expect(priceCents(priceText(price, locale), price.currency)).toBe(price.cents)
    }
  })

  it('names the currency by its sign', () => {
    expect(currencySign('EUR', 'nl')).toBe('€')
    expect(currencySign('USD', 'en')).toBe('$')
  })
})

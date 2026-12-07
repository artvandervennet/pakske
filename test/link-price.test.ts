import { describe, expect, it } from 'vitest'
import { pagePrice } from '../server/utils/link-price'

const ld = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`
const product = (offers: unknown, more: Record<string, unknown> = {}) => ld({ '@context': 'https://schema.org', '@type': 'Product', 'name': 'Lamp', offers, ...more })
const meta = (tags: Record<string, string>, by = 'property') =>
  `<html><head>${Object.entries(tags).map(([name, content]) => `<meta ${by}="${name}" content="${content}">`).join('')}</head></html>`

describe('what a product\'s page says it costs', () => {
  it('takes the price and the currency from what the page tells search engines', () => {
    expect(pagePrice(product({ '@type': 'Offer', 'price': '49.99', 'priceCurrency': 'EUR' }))).toEqual({ cents: 4999, currency: 'EUR' })
    expect(pagePrice(product({ '@type': 'Offer', 'price': 49.99, 'priceCurrency': 'EUR' }))).toEqual({ cents: 4999, currency: 'EUR' })
    expect(pagePrice(product({ price: '1299.00', priceCurrency: 'usd ' }))).toEqual({ cents: 129900, currency: 'USD' })
  })

  it('reads a point as the decimal mark, as the data should have it, and a comma where a shop wrote one', () => {
    expect(pagePrice(product({ price: '1.299', priceCurrency: 'EUR' }))).toEqual({ cents: 130, currency: 'EUR' })
    expect(pagePrice(product({ price: '1,299.00', priceCurrency: 'EUR' }))).toEqual({ cents: 129900, currency: 'EUR' })
    expect(pagePrice(product({ price: '49,99', priceCurrency: 'EUR' }))).toEqual({ cents: 4999, currency: 'EUR' })
  })

  it('takes the first offer that names a price, of several', () => {
    expect(pagePrice(product([
      { '@type': 'Offer', 'availability': 'https://schema.org/OutOfStock' },
      { '@type': 'Offer', 'price': '12.50', 'priceCurrency': 'EUR' },
      { '@type': 'Offer', 'price': '15.00', 'priceCurrency': 'EUR' },
    ]))).toEqual({ cents: 1250, currency: 'EUR' })
  })

  it('takes the lowest price of an offer that covers several', () => {
    expect(pagePrice(product({ '@type': 'AggregateOffer', 'lowPrice': '19.95', 'highPrice': '29.95', 'priceCurrency': 'EUR' }))).toEqual({ cents: 1995, currency: 'EUR' })
  })

  it('finds a price that an offer spells out apart', () => {
    expect(pagePrice(product({ '@type': 'Offer', 'priceSpecification': { price: '8.00', priceCurrency: 'GBP' } }))).toEqual({ cents: 800, currency: 'GBP' })
    expect(pagePrice(product({ '@type': 'Offer', 'priceCurrency': 'EUR', 'priceSpecification': [{ price: 8 }] }))).toEqual({ cents: 800, currency: 'EUR' })
  })

  it('takes the first variant\'s price of a product that comes in several', () => {
    expect(pagePrice(ld({ '@type': 'ProductGroup', 'name': 'Trui', 'hasVariant': [
      { '@type': 'Product', 'name': 'Trui S', 'offers': { price: '39.00', priceCurrency: 'EUR' } },
      { '@type': 'Product', 'name': 'Trui M', 'offers': { price: '41.00', priceCurrency: 'EUR' } },
    ] }))).toEqual({ cents: 3900, currency: 'EUR' })
  })

  it('finds the product among several things, in a graph, and as what the page is about', () => {
    const offers = { price: '5.00', priceCurrency: 'EUR' }
    expect(pagePrice(ld([{ '@type': 'Organization', 'name': 'Shop' }, { '@type': 'Product', 'name': 'Lamp', offers }]))).toEqual({ cents: 500, currency: 'EUR' })
    expect(pagePrice(ld({ '@graph': [{ '@type': 'WebPage' }, { '@type': ['Book', 'Product'], offers }] }))).toEqual({ cents: 500, currency: 'EUR' })
    expect(pagePrice(ld({ '@type': 'WebPage', 'mainEntity': { '@type': 'Product', offers } }))).toEqual({ cents: 500, currency: 'EUR' })
    expect(pagePrice(`${ld({ '@type': 'BreadcrumbList' })}${ld({ '@type': 'Product', offers })}`)).toEqual({ cents: 500, currency: 'EUR' })
  })

  it('is not the price of something that is no product', () => {
    expect(pagePrice(ld({ '@type': 'WebApplication', 'offers': { price: '0', priceCurrency: 'EUR' } }))).toBeNull()
    expect(pagePrice(ld({ '@type': 'Event', 'offers': { price: '25', priceCurrency: 'EUR' } }))).toBeNull()
  })

  it('never guesses a currency the page doesn\'t name', () => {
    expect(pagePrice(product({ price: '49.99' }))).toBeNull()
    expect(pagePrice(product({ price: '49.99', priceCurrency: 'euro' }))).toBeNull()
    expect(pagePrice(meta({ 'product:price:amount': '49.99' }))).toBeNull()
  })

  it('leaves out what is no price', () => {
    for (const offers of [null, 'gratis', 7, {}, { price: 'op aanvraag', priceCurrency: 'EUR' }, { price: -5, priceCurrency: 'EUR' }, { price: { value: 5 }, priceCurrency: 'EUR' }]) {
      expect(pagePrice(product(offers)), JSON.stringify(offers)).toBeNull()
    }
    expect(pagePrice('<script type="application/ld+json">{ not json </script>')).toBeNull()
    expect(pagePrice('<html><body>Lamp, 49,99 euro</body></html>')).toBeNull()
    expect(pagePrice('')).toBeNull()
  })

  it('falls back on the tags a page has for the sites that show its link', () => {
    expect(pagePrice(meta({ 'product:price:amount': '49.99', 'product:price:currency': 'EUR' }))).toEqual({ cents: 4999, currency: 'EUR' })
    expect(pagePrice(meta({ 'og:price:amount': '49,99', 'og:price:currency': 'eur' }))).toEqual({ cents: 4999, currency: 'EUR' })
    expect(pagePrice(meta({ price: '12.00', priceCurrency: 'EUR' }, 'itemprop'))).toEqual({ cents: 1200, currency: 'EUR' })
  })

  it('prefers the product\'s own data to those tags', () => {
    const page = `${meta({ 'product:price:amount': '59.99', 'product:price:currency': 'EUR' })}${product({ price: '49.99', priceCurrency: 'EUR' })}`
    expect(pagePrice(page)).toEqual({ cents: 4999, currency: 'EUR' })
  })

  it('reads no tag out of a comment or a script', () => {
    expect(pagePrice(`<!-- ${meta({ 'product:price:amount': '49.99', 'product:price:currency': 'EUR' })} -->`)).toBeNull()
    expect(pagePrice(`<script>var a = '<meta property="product:price:amount" content="1"><meta property="product:price:currency" content="EUR">'</script>`)).toBeNull()
  })

  it('reads a page that was cut off in the middle of its data', () => {
    const whole = product({ price: '49.99', priceCurrency: 'EUR' })
    expect(pagePrice(`${whole}${whole.slice(0, 60)}`)).toEqual({ cents: 4999, currency: 'EUR' })
    expect(pagePrice(whole.slice(0, 60))).toBeNull()
  })

  it('stays quick on a page made of openers', () => {
    const started = Date.now()
    expect(pagePrice('<script type="application/ld+json">'.repeat(40000))).toBeNull()
    expect(pagePrice('<meta '.repeat(100000))).toBeNull()
    expect(Date.now() - started).toBeLessThan(1500)
  })
})

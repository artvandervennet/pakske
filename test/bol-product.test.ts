import { describe, expect, it } from 'vitest'
import { bolProduct, bolProductOf, bolReader } from '../server/utils/bol-product'

describe('a link to a product at bol.com', () => {
  it('names the product, and the country and language of its page', () => {
    expect(bolProductOf(new URL('https://www.bol.com/nl/nl/p/lego-classic-11016/9300000152030837/'))).toEqual({ id: '9300000152030837', country: 'NL', language: 'nl' })
    expect(bolProductOf(new URL('https://bol.com/be/fr/p/lampe/9200000099487092?bltgh=x'))).toEqual({ id: '9200000099487092', country: 'BE', language: 'fr' })
  })

  it('is no other page of bol.com, and no other shop\'s', () => {
    for (const link of ['https://www.bol.com/nl/nl/', 'https://www.bol.com/nl/nl/verlanglijstje/123456/', 'https://www.bol.com/nl/nl/p/lamp/', 'https://www.bol.com/nl/nl/p/lamp/abc/', 'https://shop.example/nl/nl/p/lamp/9300000152030837/', 'https://bol.com.shop.example/nl/nl/p/lamp/9300000152030837/']) {
      expect(bolProductOf(new URL(link)), link).toBeNull()
    }
  })
})

describe('what bol.com\'s API says of a product', () => {
  it('gives its name, its price in euro and its picture', () => {
    expect(bolProduct({ title: ' LEGO  Classic ', offer: { price: 6.99 }, image: { url: 'https://media.s-bol.com/abc/550x550.jpg' } }))
      .toEqual({ title: 'LEGO Classic', price: { cents: 699, currency: 'EUR' }, image: 'https://media.s-bol.com/abc/550x550.jpg' })
    expect(bolProduct({ title: 'Lamp', offer: { price: 1299 } }).price).toEqual({ cents: 129900, currency: 'EUR' })
  })

  it('leaves out what isn\'t there or isn\'t right', () => {
    expect(bolProduct({ title: 'Lamp' })).toEqual({ title: 'Lamp', price: null, image: null })
    expect(bolProduct({ title: 7, offer: { price: '6.99' }, image: { url: 'http://media.s-bol.com/a.jpg' } })).toEqual({ title: null, price: null, image: null })
    expect(bolProduct({ offer: { price: -1 }, image: { url: 'javascript:alert(1)' } })).toEqual({ title: null, price: null, image: null })
    expect(bolProduct(null)).toEqual({ title: null, price: null, image: null })
    expect(bolProduct({ title: 'x'.repeat(300) }).title).toHaveLength(200)
  })
})

describe('asking bol.com\'s API', () => {
  const link = { id: '9300000152030837', country: 'BE', language: 'nl' } as const
  const never = new AbortController().signal

  function api(answers: Record<string, { status?: number, body: unknown }>) {
    const asked: { url: string, method: string, headers: Record<string, string> }[] = []
    const send = (async (url: string, init: RequestInit) => {
      asked.push({ url, method: init.method ?? 'GET', headers: init.headers as Record<string, string> })
      const answer = Object.entries(answers).find(([part]) => url.includes(part))?.[1] ?? { status: 404, body: {} }
      return new Response(JSON.stringify(answer.body), { status: answer.status ?? 200 })
    }) as typeof fetch
    return { asked, send }
  }
  const working = {
    '/token': { body: { access_token: 'tok', token_type: 'Bearer', expires_in: 299 } },
    '/to-ean': { body: { ean: '0842776106209' } },
    '/products/0842776106209': { body: { title: 'Lamp', offer: { price: 6.99 }, image: { url: 'https://media.s-bol.com/a.jpg' } } },
  }

  it('asks for a token with the keys, the EAN of the product, and then the product', async () => {
    const { asked, send } = api(working)
    const read = bolReader('id', 'secret', send)
    expect(await read(link, never)).toEqual({ title: 'Lamp', price: { cents: 699, currency: 'EUR' }, image: 'https://media.s-bol.com/a.jpg' })
    expect(asked.map(one => `${one.method} ${one.url}`)).toEqual([
      'POST https://login.bol.com/token?grant_type=client_credentials',
      'GET https://api.bol.com/marketing/catalog/v1/products/9300000152030837/to-ean',
      'GET https://api.bol.com/marketing/catalog/v1/products/0842776106209?country-code=BE&include-image=true&include-offer=true',
    ])
    expect(asked[0]!.headers.Authorization).toBe(`Basic ${Buffer.from('id:secret').toString('base64')}`)
    expect(asked[2]!.headers).toMatchObject({ 'Authorization': 'Bearer tok', 'Accept-Language': 'nl', 'Accept': 'application/json' })
  })

  it('uses one token until shortly before it ends, also for products asked together', async () => {
    const { asked, send } = api(working)
    let now = 0
    const read = bolReader('id', 'secret', send, () => now)
    await Promise.all([read(link, never), read(link, never)])
    now = 268_000
    await read(link, never)
    expect(asked.filter(one => one.url.includes('/token'))).toHaveLength(1)
    now = 270_000
    await read(link, never)
    expect(asked.filter(one => one.url.includes('/token'))).toHaveLength(2)
  })

  it('throws when bol.com refuses the keys, doesn\'t know the product, or answers something else', async () => {
    await expect(bolReader('id', 'wrong', api({ ...working, '/token': { status: 401, body: {} } }).send)(link, never)).rejects.toThrow()
    await expect(bolReader('id', 'secret', api({ ...working, '/to-ean': { status: 404, body: {} } }).send)(link, never)).rejects.toThrow()
    await expect(bolReader('id', 'secret', api({ ...working, '/to-ean': { body: { ean: 'x' } } }).send)(link, never)).rejects.toThrow()
    const failing = api({ ...working, '/token': { status: 401, body: {} } })
    const read = bolReader('id', 'wrong', failing.send)
    await read(link, never).catch(() => {})
    await read(link, never).catch(() => {})
    // A refused token isn't kept: the next wish asks again.
    expect(failing.asked).toHaveLength(2)
  })
})

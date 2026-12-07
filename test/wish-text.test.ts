import { describe, expect, it } from 'vitest'
import { wishFromText } from '../shared/utils/wish-text'

describe('what someone typed for a new wish', () => {
  it('is the title when it holds no link', () => {
    expect(wishFromText('Een warme sjaal')).toEqual({ title: 'Een warme sjaal', urls: [], titleFromLink: false })
    expect(wishFromText('www.shop.example of http zonder adres')).toEqual({ title: 'www.shop.example of http zonder adres', urls: [], titleFromLink: false })
  })

  it('takes a link alone as the wish\'s link, under the shop\'s name until its page is read', () => {
    expect(wishFromText('https://www.shop.example/lamp?kleur=groen')).toEqual({ title: 'shop.example', urls: ['https://www.shop.example/lamp?kleur=groen'], titleFromLink: true })
    expect(wishFromText('  http://shop.example/lamp  ')).toEqual({ title: 'shop.example', urls: ['http://shop.example/lamp'], titleFromLink: true })
  })

  it('keeps the words beside a link as the title', () => {
    expect(wishFromText('Lamp https://shop.example/lamp')).toEqual({ title: 'Lamp', urls: ['https://shop.example/lamp'], titleFromLink: false })
    expect(wishFromText('https://shop.example/lamp  in het groen')).toEqual({ title: 'in het groen', urls: ['https://shop.example/lamp'], titleFromLink: false })
    expect(wishFromText('Lamp: https://shop.example/lamp')).toEqual({ title: 'Lamp', urls: ['https://shop.example/lamp'], titleFromLink: false })
  })

  it('leaves what closes a sentence or a bracket out of the link', () => {
    expect(wishFromText('Deze (https://shop.example/lamp).')).toEqual({ title: 'Deze', urls: ['https://shop.example/lamp'], titleFromLink: false })
  })

  it('takes several links in their order, each once, and no more than a wish holds', () => {
    expect(wishFromText('https://a.example/1 https://b.example/2 https://a.example/1').urls).toEqual(['https://a.example/1', 'https://b.example/2'])
    const six = [1, 2, 3, 4, 5, 6].map(n => `https://shop.example/${n}`)
    const read = wishFromText(six.join(' '))
    expect(read.urls).toEqual(six.slice(0, 5))
    expect(read).toMatchObject({ title: six[5], titleFromLink: false })
  })

  it('leaves alone what only looks like a link', () => {
    expect(wishFromText('https://')).toEqual({ title: 'https://', urls: [], titleFromLink: false })
    expect(wishFromText('javascript:alert(1)')).toEqual({ title: 'javascript:alert(1)', urls: [], titleFromLink: false })
  })
})

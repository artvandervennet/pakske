import type { GivenGroup, GivingGroup, OwnGift } from '../schemas/list'

const plain = (name: string) => name.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase()

/**
 * Puts what someone wrote down themselves beside what they ticked. A gift goes under the
 * person with that name when the ticks have a group for that one person, whatever the capitals
 * and accents, and under a group of its own after the others when they don't. The match is on
 * the words alone: it is the giver's own page, and nothing is looked up for it.
 */
export function withOwnGifts(groups: GivenGroup[], gifts: OwnGift[]): GivingGroup[] {
  const all: GivingGroup[] = groups.map(group => ({ ...group, own: [] }))
  const byName = new Map<string, GivingGroup>()
  for (const group of all) {
    if (group.names.length === 1 && !byName.has(plain(group.names[0]!))) byName.set(plain(group.names[0]!), group)
  }
  for (const gift of gifts) {
    const key = plain(gift.forName)
    let group = byName.get(key)
    if (!group) {
      group = { names: [gift.forName], wishes: [], own: [] }
      byName.set(key, group)
      all.push(group)
    }
    group.own.push(gift)
  }
  return all
}

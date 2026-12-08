import type { MyLists } from '../schemas/list'

export function startingList(mine: MyLists | null | undefined): string | null {
  if (!mine) return null
  return mine.lists.some(list => list.token === mine.last) ? mine.last : (mine.lists[0]?.token ?? null)
}

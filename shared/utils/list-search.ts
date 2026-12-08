export interface SearchableList {
  title: string
  owners: string[]
}

function plain(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

export function searchLists<T extends SearchableList>(lists: T[], query: string): T[] {
  const words = plain(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return lists
  return lists.filter((list) => {
    const texts = [list.title, ...list.owners].map(plain)
    return words.every(word => texts.some(text => text.includes(word)))
  })
}

import type { WishChange } from '#shared/utils/wish-edit'
import type { PageChanges } from './useChanges'

export function useIdeaSave(ideaId: () => number, token: () => string, changes: PageChanges) {
  const list = injectListChanges()
  const url = () => `/api/lists/${token()}/ideas/${ideaId()}`

  function set(change: WishChange): Promise<unknown> {
    const [field] = Object.keys(change) as (keyof WishChange)[]
    if (!field) return Promise.resolve(null)
    const value = change[field]
    const at = url()
    // A price is shown as one that was typed, and sent without that mark.
    const shown = field === 'price' && change.price ? { ...change.price, fromLink: false } : value
    return list.track(changes.change(`${ideaId()}:${field}`, shown,
      () => $fetch(at, { method: 'PATCH', body: { [field]: value } }),
      (a, b) => JSON.stringify(a) === JSON.stringify(b)))
  }

  return useSaving({
    url,
    set,
    removeImage: () => list.track(changes.change(`${ideaId()}:image`, true, () => $fetch(`${url()}/image`, { method: 'DELETE' }))),
    refresh: changes.reload,
  })
}

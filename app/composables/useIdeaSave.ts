import type { WishChange } from '#shared/utils/wish-edit'
import type { PageChanges } from './useChanges'

export function useIdeaSave(ideaId: () => number, token: () => string, changes: PageChanges) {
  const list = injectListChanges()
  const undo = useUndo()
  const { t } = useI18n()
  const url = () => `/api/lists/${token()}/ideas/${ideaId()}`

  function set(change: WishChange, undoing?: string): Promise<unknown> {
    const [field] = Object.keys(change) as (keyof WishChange)[]
    if (!field) return Promise.resolve(null)
    // A new link can bring a photo, which a photo's removal sent after it would take away.
    if (field === 'urls') void undo.commit()
    const value = change[field]
    const at = url()
    // A price is shown as one that was typed, and sent without that mark.
    const shown = field === 'price' && change.price ? { ...change.price, fromLink: false } : value
    const send = () => $fetch<unknown>(at, { method: 'PATCH', body: { [field]: value }, keepalive: undoing !== undefined })
    return list.track(changes.change(`${ideaId()}:${field}`, shown,
      () => (undoing === undefined ? send() : undo.hold(undoing, send)),
      (a, b) => JSON.stringify(a) === JSON.stringify(b)), undoing !== undefined)
  }

  return useSaving({
    url,
    set,
    removeImage: () => {
      const at = `${url()}/image`
      return list.track(changes.change(`${ideaId()}:image`, true,
        () => undo.hold(t('undo.picture'), () => $fetch<unknown>(at, { method: 'DELETE', keepalive: true }))), true)
    },
    refresh: changes.reload,
  })
}

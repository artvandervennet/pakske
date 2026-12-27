export function useWishSave(wishId: () => number, token: () => string, refresh: () => Promise<unknown>) {
  const changes = injectListChanges()
  return useSaving({
    url: () => `/api/lists/${token()}/wishes/${wishId()}`,
    set: change => changes.setWish(wishId(), change),
    removeImage: () => changes.removeImage(wishId()),
    refresh,
  })
}

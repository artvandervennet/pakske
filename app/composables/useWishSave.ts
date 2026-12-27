export function useWishSave(wishId: () => number, token: () => string, refresh: () => Promise<unknown>) {
  const changes = injectListChanges()
  return useSaving({
    url: () => `/api/lists/${token()}/wishes/${wishId()}`,
    set: (change, undoing) => changes.setWish(wishId(), change, undoing),
    removeImage: () => changes.removeImage(wishId()),
    refresh,
  })
}

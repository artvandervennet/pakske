import type { WishView } from '#shared/schemas/list'

export function useWishStatus() {
  const { t } = useI18n()
  return {
    line: (wish: WishView) => wishLine(wish, t),
    amountTag: (wish: WishView) => wishAmountTag(wish, t),
  }
}

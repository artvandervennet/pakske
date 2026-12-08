import type { WishView } from '#shared/schemas/list'

export function useBuyAnonymously() {
  const chosen = useState<Record<number, boolean>>('buy-anonymously', () => ({}))
  const secretList = useState('buy-anonymously-secret', () => false)
  const { user } = useUserSession()

  const choiceFor = (wishId: number): boolean | undefined => chosen.value[wishId]

  const isAnonymous = (wish: WishView): boolean =>
    anonymousShown(wish, choiceFor(wish.id), secretList.value || (user.value?.anonymousDefault ?? false))

  function choose(wishId: number, anonymous: boolean | undefined) {
    const next = { ...chosen.value }
    if (anonymous === undefined) delete next[wishId]
    else next[wishId] = anonymous
    chosen.value = next
  }

  return { isAnonymous, choiceFor, choose, secretList }
}

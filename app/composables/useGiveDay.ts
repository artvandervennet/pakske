/**
 * The day someone says they give a wish, from the moment they choose it until the list has it.
 * It goes out with the tick's own request, as giving without a name does (`useBuyAnonymously`).
 */
export function useGiveDay() {
  const chosen = useState<Record<number, string | null>>('give-day', () => ({}))

  const dayFor = (wishId: number): string | null | undefined => chosen.value[wishId]

  function choose(wishId: number, day: string | null | undefined) {
    const next = { ...chosen.value }
    if (day === undefined) delete next[wishId]
    else next[wishId] = day
    chosen.value = next
  }

  return { dayFor, choose }
}

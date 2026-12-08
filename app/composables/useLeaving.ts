export function useLeaving() {
  const { t } = useI18n()
  const { parse } = useApiError()
  const going = useState<string[]>('leaving', () => [])
  const refusal = useState<{ kind: 'list' | 'santa', message: string } | null>('leaving-refused', () => null)

  const hides = (key: string) => going.value.includes(key)

  const refused = (kind: 'list' | 'santa') => (refusal.value?.kind === kind ? refusal.value.message : '')

  function seen() {
    refusal.value = null
  }

  async function leave(key: string, words: { title: string, how: 'delete' | 'leave' }, to: string, before: () => Promise<unknown>, request: () => Promise<unknown>) {
    const kind = key.startsWith('santa:') ? 'santa' : 'list'
    refusal.value = null
    going.value = [...going.value, key]
    const sent = (async () => {
      await before()
      await request().catch(notFoundIsDone)
    })()
    await navigateTo(to)
    try {
      await sent
      // The page there was loaded before the server took it: load it again, and only then stop
      // hiding, so it doesn't come back for a moment.
      await refreshNuxtData()
    }
    catch (error) {
      const reason = parse(error).message
      refusal.value = { kind, message: t(`${kind}.${words.how}Refused`, { title: words.title, reason }) }
      await refreshNuxtData()
    }
    finally {
      const at = going.value.indexOf(key)
      if (at !== -1) going.value = going.value.filter((_, index) => index !== at)
    }
  }

  return { hides, refused, seen, leave }
}

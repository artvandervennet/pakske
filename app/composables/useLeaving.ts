/**
 * Deleting or leaving a list or a Secret Santa group, which ends on another page: the home page
 * for a list, the page of groups for a group. The person goes there at the yes, and the list or
 * the group is already left out where those pages show it (`hides`). The request follows,
 * after whatever the page left was still sending (`before`).
 *
 * Once the server took it, the page that shows is loaded again, and then nothing is hidden any
 * more. A refusal shows it again, as the server still has it, with a sentence that names it and
 * says why (`refused`), in the place that page says what went wrong with its lists or groups.
 *
 * The state is the app's (useState), not the page's: the page that asked is gone by the time the
 * server answers.
 */
export function useLeaving() {
  const { t } = useI18n()
  const { parse } = useApiError()
  const going = useState<string[]>('leaving', () => [])
  const refusal = useState<{ kind: 'list' | 'santa', message: string } | null>('leaving-refused', () => null)

  /** Whether the list or group `key` names (`list:<token>`, `santa:<token>`) is being deleted or left. */
  const hides = (key: string) => going.value.includes(key)

  /** What went wrong with the last delete or leave of a list or a group (`kind`), or ''. */
  const refused = (kind: 'list' | 'santa') => (refusal.value?.kind === kind ? refusal.value.message : '')

  /** Forgets that sentence, once the page that said it is left. */
  function seen() {
    refusal.value = null
  }

  /**
   * Hides `key`, goes to `to`, and sends `request` after `before`. `title` and `how` are for the
   * sentence a refusal shows.
   */
  async function leave(key: string, words: { title: string, how: 'delete' | 'leave' }, to: string, before: () => Promise<unknown>, request: () => Promise<unknown>) {
    const kind = key.startsWith('santa:') ? 'santa' : 'list'
    refusal.value = null
    going.value = [...going.value, key]
    // Pressed again after Back, the list or group may be gone already by the first request: that
    // is what was asked for.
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
    // One of a key that is there twice (pressed again after Back) stays until its own request ends.
    finally {
      const at = going.value.indexOf(key)
      if (at !== -1) going.value = going.value.filter((_, index) => index !== at)
    }
  }

  return { hides, refused, seen, leave }
}

/**
 * Edit mode on the lists page: tick lists, then delete your own or take other people's off the
 * page. A list is known here by its token, which no two lists share.
 *
 * `each` takes the lists off the page at the press (through the page's `changes`, as
 * `list:<token>`, which the page leaves out) and unticks them; a request per list follows.
 * A refusal brings back exactly the lists it was about, ticked again while edit mode is on and
 * nothing unticked everything meanwhile (another tab), and
 * says why. A list that is gone already (another tab, another owner) counts as done. Once
 * nothing is on its way the page's lists are loaded again. Edit mode stays on.
 */
export function useListsEdit(options: { changes: PageChanges }) {
  const { parse } = useApiError()

  const editing = ref(false)
  const selected = reactive(new Set<string>())
  const error = ref('')
  // Counts the times everything was unticked (another tab, edit mode left or entered again): a
  // refusal that comes after that ticks nothing again, as those lists are no longer the choice.
  let cleared = 0

  function enter() {
    cleared++
    selected.clear()
    error.value = ''
    editing.value = true
  }

  function leave() {
    editing.value = false
    cleared++
    selected.clear()
    error.value = ''
  }

  function toggle(token: string, on: boolean) {
    if (on) selected.add(token)
    else selected.delete(token)
    error.value = ''
  }

  /** Unticks everything, as when the page shows other lists than the ticked ones. */
  function clear() {
    cleared++
    selected.clear()
    error.value = ''
  }

  /**
   * The lists go and are unticked at once; resolves once every request is answered. What a
   * request needs must be read before this is called: it goes out after the press.
   */
  async function each(tokens: string[], request: (token: string) => Promise<unknown>): Promise<void> {
    if (!tokens.length) return
    error.value = ''
    const choice = cleared
    for (const token of tokens) selected.delete(token)
    const answers = await Promise.all(tokens.map(async token =>
      [token, await options.changes.change(`list:${token}`, true, () => request(token).catch(notFoundIsDone))] as const))
    const refused = answers.filter(([, failure]) => failure !== null)
    if (!refused.length) return
    error.value = parse(refused[0]![1]).message
    if (editing.value && cleared === choice) {
      for (const [token] of refused) selected.add(token)
    }
  }

  return { editing, selected, error, enter, leave, toggle, clear, each }
}

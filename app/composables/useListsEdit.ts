export function useListsEdit(options: { changes: PageChanges }) {
  const { parse } = useApiError()
  const undo = useUndo()

  const editing = ref(false)
  const selected = reactive(new Set<string>())
  const error = ref('')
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

  function clear() {
    cleared++
    selected.clear()
    error.value = ''
  }

  /** What a request needs must be read before this is called: it goes out after the press. */
  async function each(tokens: string[], message: string, request: (token: string) => Promise<unknown>): Promise<void> {
    if (!tokens.length) return
    error.value = ''
    const choice = cleared
    for (const token of tokens) selected.delete(token)
    // One undo for all of them, and still a request and an answer for each.
    const sent = new Map<string, Promise<unknown>>()
    const held = undo.hold(message, () => {
      for (const token of tokens) sent.set(token, request(token).catch(notFoundIsDone))
      return Promise.allSettled(sent.values())
    })
    const answers = await Promise.all(tokens.map(async token =>
      [token, await options.changes.change(`list:${token}`, true, () => held.then(() => sent.get(token)))] as const))
    const refused = answers.filter(([, failure]) => failure !== null)
    if (!refused.length) return
    error.value = parse(refused[0]![1]).message
    if (editing.value && cleared === choice) {
      for (const [token] of refused) selected.add(token)
    }
  }

  return { editing, selected, error, enter, leave, toggle, clear, each }
}

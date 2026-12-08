import type { RowId } from '#shared/utils/temp-ids'
import type { ChangeFailure } from './useListChanges'

/** One of the viewer's own notes or messages open as a field, and what a refused edit hands back to it. */
export function useCommentEdit(root: () => HTMLElement | null, send: (id: string, text: string) => Promise<ChangeFailure | null>) {
  const changes = injectListChanges()
  const { parse } = useApiError()
  const open = ref<RowId | null>(null)

  const isOpen = (id: string) => open.value === changes.keyOf(id) || changes.refusedEdits.has(changes.keyOf(id))
  const failureOf = (id: string) => changes.refusedEdits.get(changes.keyOf(id)) ?? null

  const fieldOf = (key: RowId) => root()?.querySelector<HTMLElement>(`[data-edit="${CSS.escape(String(key))}"] .inline-edit`)

  async function start(id: string) {
    open.value = changes.keyOf(id)
    await nextTick()
    fieldOf(open.value)?.focus()
  }

  // The field closes at the press, before the server answers: a refusal opens it again with what was typed.
  async function save(id: string, text: string, saved: string): Promise<string | null> {
    const key = changes.keyOf(id)
    if (cleanText(text, 'text') === saved) return null
    const failure = await send(id, text)
    if (failure === null) return null
    const parsed = parse(failure)
    const reason = parsed.fields.body ?? parsed.message
    changes.refusedEdits.set(key, { text, reason })
    await nextTick()
    if (!document.activeElement || document.activeElement === document.body) fieldOf(key)?.focus()
    return reason
  }

  async function done(id: string, how: 'enter' | 'escape' | 'blur') {
    const key = changes.keyOf(id)
    if (open.value === key) open.value = null
    changes.refusedEdits.delete(key)
    await nextTick()
    // Leaving by Tab lands on the save button, which goes with the field: the focus would be nowhere.
    if (how === 'blur' && document.activeElement && document.activeElement !== document.body) return
    root()?.querySelector<HTMLElement>(`[data-edits="${CSS.escape(String(key))}"]`)?.focus()
  }

  return { isOpen, failureOf, start, save, done }
}

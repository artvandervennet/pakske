import type { RowId } from '#shared/utils/temp-ids'
import type { ChangeFailure } from './useListChanges'

/** One of the viewer's own notes or messages open as a field, and what a refused edit hands back to it. */
export function useCommentEdit(root: () => HTMLElement | null, send: (id: string, text: string) => Promise<ChangeFailure | null>) {
  const changes = injectListChanges()
  const { parse } = useApiError()
  const open = ref<RowId | null>(null)
  const refused = ref<{ key: RowId, text: string, reason: string } | null>(null)

  const isOpen = (id: string) => open.value === changes.keyOf(id)
  const failureOf = (id: string) => (refused.value?.key === changes.keyOf(id) ? refused.value : null)

  async function start(id: string) {
    open.value = changes.keyOf(id)
    await nextTick()
    root()?.querySelector<HTMLElement>('.note-edit .inline-edit')?.focus()
  }

  // The field closes at the press, before the server answers: a refusal opens it again with what was typed.
  async function save(id: string, text: string, saved: string): Promise<string | null> {
    const key = changes.keyOf(id)
    if (cleanText(text, 'text') === saved) return null
    const failure = await send(id, text)
    if (failure === null) return null
    const parsed = parse(failure)
    const reason = parsed.fields.body ?? parsed.message
    refused.value = { key, text, reason }
    open.value = key
    return reason
  }

  async function done(id: string, how: 'enter' | 'escape' | 'blur') {
    const key = changes.keyOf(id)
    if (open.value === key) open.value = null
    if (refused.value?.key === key) refused.value = null
    if (how === 'blur') return
    await nextTick()
    root()?.querySelector<HTMLElement>(`[data-edits="${CSS.escape(String(key))}"]`)?.focus()
  }

  return { isOpen, failureOf, start, save, done }
}

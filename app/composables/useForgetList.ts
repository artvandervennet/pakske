export function useForgetList(changes: PageChanges, after: () => HTMLElement | null | undefined) {
  const { parse } = useApiError()
  const { t } = useI18n()
  const undo = useUndo()
  const removeError = ref('')

  async function forget(token: string) {
    removeError.value = ''
    const done = changes.change(`list:${token}`, true, () => undo.hold(t('undo.forgot', 1),
      () => $fetch(`/api/home/opened/${token}`, { method: 'DELETE', keepalive: true }).catch(notFoundIsDone)))
    await nextTick()
    if (!document.activeElement || document.activeElement === document.body) after()?.focus()
    const failure = await done
    if (failure !== null) removeError.value = parse(failure).message
  }

  return { removeError, forget }
}

export function notFoundIsDone(error: unknown) {
  const code = (error as { data?: { data?: { code?: string }, code?: string } } | null)?.data
  if ((code?.data?.code ?? code?.code) === 'not_found') return
  throw error
}

// "Weghalen" on a visited list, for the home page and the lists page. It only takes the list
// off the person's visited lists (in the account, or in the cookie when logged out); the link
// keeps working.
//
// The row goes at the press (the page leaves out a list `changes` has as gone, under
// `list:<token>`), and the request follows. The button that had the focus is gone with its row,
// so the focus goes to the element `after` names: a heading or a tab that is still there. A
// refusal brings the row back where it was, with the reason above the lists. A list that is
// gone already counts as forgotten.
export function useForgetList(changes: PageChanges, after: () => HTMLElement | null | undefined) {
  const { parse } = useApiError()
  const removeError = ref('')

  async function forget(token: string) {
    removeError.value = ''
    const done = changes.change(`list:${token}`, true, () => $fetch(`/api/home/opened/${token}`, { method: 'DELETE' }).catch(notFoundIsDone))
    await nextTick()
    if (!document.activeElement || document.activeElement === document.body) after()?.focus()
    const failure = await done
    if (failure !== null) removeError.value = parse(failure).message
  }

  return { removeError, forget }
}

/** A list, request or notice that is gone already: what was asked for is done. */
export function notFoundIsDone(error: unknown) {
  const code = (error as { data?: { data?: { code?: string }, code?: string } } | null)?.data
  if ((code?.data?.code ?? code?.code) === 'not_found') return
  throw error
}

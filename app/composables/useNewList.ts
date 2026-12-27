export function useNewList() {
  const localePath = useLocalePath()
  const undo = useUndo()
  const { parse } = useApiError()
  const creating = ref(false)
  const createError = ref('')

  async function createList(title: string) {
    creating.value = true
    createError.value = ''
    try {
      // A list that was just deleted still counts for how many someone can have.
      await undo.commit()
      const list = await $fetch<{ token: string }>('/api/lists', { method: 'POST', body: { title } })
      await navigateTo(localePath(`/l/${list.token}`))
    }
    catch (error) {
      const parsed = parse(error)
      createError.value = parsed.fields.title ?? parsed.message
    }
    finally {
      creating.value = false
    }
  }

  return { creating, createError, createList }
}

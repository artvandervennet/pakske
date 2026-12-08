import type { ListView } from '#shared/schemas/list'

/**
 * The page sends an owner on to `movedTo` itself, since only a page's own setup can send
 * someone on after waiting for data.
 */
type Answer = ListView | { movedTo: string }

export async function useListView(token: MaybeRefOrGetter<string>) {
  const event = useRequestEvent()
  const headers = useRequestHeaders(['cookie'])
  const url = () => `/api/lists/${encodeURIComponent(toValue(token))}`

  const askedAt = new WeakMap<object, number>()
  const result = await useAsyncData(() => `list:${toValue(token)}`, async () => {
    if (import.meta.server && event) {
      // On the server the API answers Nuxt, not the browser, so its cookies are passed on to the
      // page's own response.
      const response = await $fetch.raw<Answer>(url(), { headers })
      for (const cookie of response.headers.getSetCookie()) event.node.res.appendHeader('set-cookie', cookie)
      return response._data!
    }
    const at = syncStamp()
    const answer = await $fetch<Answer>(url())
    askedAt.set(answer, at)
    return answer
  })
  if (result.error.value || !result.data.value) {
    throw pageError(result.error.value?.statusCode ?? 404)
  }
  const first = result.data.value
  const movedTo = ref('movedTo' in first ? first.movedTo : null)
  // A refresh that fails resets the data, so the page keeps the last list it got.
  const nothing: ListView = { token: toValue(token), title: '', note: null, owners: [], viewerOwnsList: false, deleted: false, old: false, sections: [], wishes: [] }
  const list = shallowRef('movedTo' in first ? nothing : first) as Ref<ListView>
  const gone = ref(false)
  const servedAt = ref(0)
  watch(result.data, (value) => {
    if (!value) return
    if ('movedTo' in value) return void (movedTo.value = value.movedTo)
    list.value = value
    servedAt.value = askedAt.get(value) ?? 0
    gone.value = false
  })
  watch(result.error, (error) => {
    if (error?.statusCode === 404) gone.value = true
  })
  return { list, servedAt: readonly(servedAt), gone: readonly(gone), refresh: result.refresh, movedTo: readonly(movedTo) }
}

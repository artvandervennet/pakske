// How many notices and friend requests the person hasn't seen yet, for the dot on the header's
// bell. One fetch under one key, so marking them seen where they are read (the panel the bell
// opens, or the friends page for requests) takes the dot away at once, before the server has
// heard of it. If it doesn't hear of it, the count is fetched again and the dot comes back.
// Logged out there is nothing to fetch: logging in and out reload the whole page.
export function useNotices() {
  const { loggedIn } = useUserSession()
  const { data, refresh } = useFetch('/api/notices/unseen', {
    key: 'notices-unseen',
    immediate: loggedIn.value,
    default: () => ({ unseen: 0 }),
  })

  const unseen = computed(() => data.value.unseen)

  // The dot also counts friend requests that wait for an answer; seeing them takes it away,
  // though each stays until it is answered. The dot goes at once; the server hears of it once
  // `read` is done, so the rows that were new still come as new this once.
  async function markSeen(read: Promise<unknown>) {
    data.value = { unseen: 0 }
    try {
      await read
      await Promise.all([
        $fetch('/api/notices/seen', { method: 'POST' }),
        $fetch<unknown>('/api/friends/requests/seen', { method: 'POST' }),
      ])
    }
    catch (error) {
      await refresh()
      throw error
    }
  }

  /**
   * The friends page shows the requests but not the notices: only those are seen there, the
   * ones that were new among `requests`.
   */
  async function markRequestsSeen(requests: readonly { fresh: boolean }[]) {
    data.value = { unseen: unseenAfterRequests(data.value.unseen, requests) }
    try {
      await $fetch<unknown>('/api/friends/requests/seen', { method: 'POST' })
    }
    finally {
      await refresh()
    }
  }

  return { unseen, markSeen, markRequestsSeen }
}

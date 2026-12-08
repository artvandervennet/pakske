export function useNotices() {
  const { loggedIn } = useUserSession()
  const { data, refresh } = useFetch('/api/notices/unseen', {
    key: 'notices-unseen',
    immediate: loggedIn.value,
    default: () => ({ unseen: 0 }),
  })

  const unseen = computed(() => data.value.unseen)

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

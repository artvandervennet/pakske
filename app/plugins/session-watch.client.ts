export default defineNuxtPlugin(() => {
  const { user } = useUserSession()
  const idAtLoad = user.value?.id ?? null
  let checking = false

  async function check() {
    if (checking || document.visibilityState !== 'visible') return
    checking = true
    try {
      const session = await $fetch<{ user?: { id: number } }>('/api/_auth/session')
      if ((session.user?.id ?? null) !== idAtLoad) window.location.reload()
    }
    catch {
    }
    finally {
      checking = false
    }
  }

  document.addEventListener('visibilitychange', check)
  window.addEventListener('focus', check)
  // A page restored by the Back button was rendered for whoever was logged in back then.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) window.location.reload()
  })
})

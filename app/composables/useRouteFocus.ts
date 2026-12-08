export function useRouteFocus() {
  if (import.meta.server) return
  let changed = false
  useRouter().afterEach((to, from) => {
    if (to.path !== from.path) changed = true
  })
  useNuxtApp().hook('page:finish', () => {
    if (!changed) return
    changed = false
    document.getElementById('main')?.focus({ preventScroll: true })
  })
}

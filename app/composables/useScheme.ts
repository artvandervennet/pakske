// Kept under 'gesso-scheme', which the script in nuxt.config.ts reads before the stylesheets apply.
// The server can't know what this browser holds, so `current` is null until the page is alive.
const KEY = 'gesso-scheme'
export const SCHEMES = ['auto', 'light', 'dark'] as const
export type Scheme = typeof SCHEMES[number]
export const SCHEME_LABEL: Record<Scheme, string> = { auto: 'settings.schemeAuto', light: 'settings.schemeLight', dark: 'settings.schemeDark' }

export function useScheme() {
  const current = ref<Scheme | null>(null)

  function sync() {
    const scheme = document.documentElement.dataset.scheme
    current.value = SCHEMES.find(known => known === scheme) ?? 'light'
  }

  onMounted(() => {
    sync()
    document.addEventListener('gesso:schemechange', sync)
  })
  onBeforeUnmount(() => document.removeEventListener('gesso:schemechange', sync))

  function choose(scheme: Scheme) {
    document.documentElement.dataset.scheme = scheme
    try {
      localStorage.setItem(KEY, scheme)
    }
    catch { /* A browser that keeps nothing: the choice lasts as long as this page. */ }
    document.dispatchEvent(new CustomEvent('gesso:schemechange', { detail: { scheme } }))
  }

  return { current, choose }
}

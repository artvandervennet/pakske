import type { InjectionKey } from 'vue'

export interface GiverNames { names: Readonly<Ref<string[]>>, load: () => void }

const key: InjectionKey<GiverNames> = Symbol('giver-names')

/** Held by the page and not by the app, so nothing is left of them for whoever logs in next. */
export function provideGiverNames(known?: () => string[]) {
  const fetched = ref<string[]>([])
  let asked = known !== undefined
  provide(key, {
    names: computed(() => known?.() ?? fetched.value),
    load: () => {
      if (asked) return
      asked = true
      // Without them the name is typed, as it can be anyway.
      $fetch<string[]>('/api/received/names').then(names => (fetched.value = names), () => (asked = false))
    },
  })
}

export function useGiverNames(): GiverNames {
  const given = inject(key, null)
  if (!given) throw new Error('useGiverNames() needs a page that calls provideGiverNames()')
  return given
}

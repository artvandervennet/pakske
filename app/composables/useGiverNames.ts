import type { InjectionKey } from 'vue'

export interface GiverNames { names: Readonly<Ref<string[]>>, load: () => void, used: (name: string) => void }

const key: InjectionKey<GiverNames> = Symbol('giver-names')

/** Held by the page and not by the app, so nothing is left of them for whoever logs in next. */
export function provideGiverNames(known?: () => string[]) {
  const fetched = ref<string[]>([])
  let asked = known !== undefined
  const add = (name: string) => {
    if (!fetched.value.some(other => plain(other) === plain(name))) fetched.value.push(name)
  }
  provide(key, {
    names: computed(() => known?.() ?? fetched.value),
    load: () => {
      if (asked) return
      asked = true
      // Without them the name is typed, as it can be anyway.
      $fetch<string[]>('/api/received/names').then(names => names.forEach(add), () => (asked = false))
    },
    // Whoever gave one thing often gave the next one too.
    used: (name) => {
      fetched.value = [name, ...fetched.value.filter(other => plain(other) !== plain(name))]
    },
  })
}

export function useGiverNames(): GiverNames {
  const given = inject(key, null)
  if (!given) throw new Error('useGiverNames() needs a page that calls provideGiverNames()')
  return given
}

import type { InjectionKey } from 'vue'
import type { TickQuestion } from '#shared/utils/wish-tick'

export type AskTickWarning = (title: string, question: TickQuestion) => Promise<boolean>

const key: InjectionKey<AskTickWarning> = Symbol('tick-warning')

export function provideTickWarning(ask: AskTickWarning) {
  provide(key, ask)
}

export function useTickWarning(): AskTickWarning {
  const ask = inject(key, null)
  // Without a dialog an owner could lose what they wrote with a gift. Better to fail loudly.
  if (!ask) throw new Error('useTickWarning() needs a page that calls provideTickWarning()')
  return ask
}

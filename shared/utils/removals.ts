export function createRemovals() {
  const going = new Set<Promise<unknown>>()

  return {
    add<T>(work: Promise<T>): Promise<T> {
      going.add(work)
      const done = () => going.delete(work)
      void work.then(done, done)
      return work
    },
    before(): () => Promise<void> {
      const now = [...going]
      return async () => {
        await Promise.allSettled(now)
      }
    },
  }
}

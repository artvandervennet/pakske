/**
 * Deletes of messages and conversations on their way. A message waits for the ones that were on
 * their way when it was written, so it can't land in a conversation that is going and be put
 * beside the message deleted before it. That includes the delete of a message that is itself still
 * being sent: that delete waits for the message's id, and a message written after it waits for
 * the delete. A delete pressed after a message was written isn't waited for, so a message never
 * waits for its own delete.
 *
 * No Vue in here, so the tests can drive it.
 */
export function createRemovals() {
  const going = new Set<Promise<unknown>>()

  return {
    /** Counts `work` as a delete on its way until it is done or refused. */
    add<T>(work: Promise<T>): Promise<T> {
      going.add(work)
      const done = () => going.delete(work)
      void work.then(done, done)
      return work
    },
    /** For a message written now: resolves once the deletes on their way now are done or refused. */
    before(): () => Promise<void> {
      const now = [...going]
      return async () => {
        await Promise.allSettled(now)
      }
    },
  }
}

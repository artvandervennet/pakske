import { findUserById, sessionBelongsTo } from '../domain/users'

// /api/_auth/session reads the cookie without asking the database: without this check, a cookie for
// an account that is gone, or whose id now belongs to someone else, would still show a name.
export default defineNitroPlugin(() => {
  sessionHooks.hook('fetch', async (session, event) => {
    if (!session.user) return
    const account = findUserById(useDb(), session.user.id)
    if (account && sessionBelongsTo(session.user, account)) {
      Object.assign(session.user, sessionUserOf(account))
      return
    }
    await clearUserSession(event)
    // The answer is built from this object after the hook, so without a user in it the page,
    // and the session watcher in another tab, see someone logged out.
    delete session.user
  })
})

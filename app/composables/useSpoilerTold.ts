/**
 * Whether this person said yes to the warning that a check can name a giver, for as long as the
 * tab is open. Per account, so whoever logs in next in the same tab is warned as well.
 */
export function useSpoilerTold() {
  const { user } = useUserSession()
  const key = () => `spoiler-told-${user.value?.id}`
  // A browser that keeps nothing asks every time, which is the safe side.
  return {
    told: () => {
      try {
        return sessionStorage.getItem(key()) !== null
      }
      catch {
        return false
      }
    },
    tell: () => {
      try {
        sessionStorage.setItem(key(), '1')
      }
      catch { /* Asked again next time. */ }
    },
  }
}

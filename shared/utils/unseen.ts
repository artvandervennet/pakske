/**
 * The bell's count once the friends page has shown the requests (useNotices.ts): the count
 * holds the notices not seen yet and the requests that are new (`fresh`), and seeing the
 * requests takes only those away. The page shows it at once; the server's count follows.
 */
export function unseenAfterRequests(unseen: number, requests: readonly { fresh: boolean }[]): number {
  return Math.max(0, unseen - requests.filter(request => request.fresh).length)
}

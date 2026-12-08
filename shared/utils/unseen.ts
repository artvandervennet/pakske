export function unseenAfterRequests(unseen: number, requests: readonly { fresh: boolean }[]): number {
  return Math.max(0, unseen - requests.filter(request => request.fresh).length)
}

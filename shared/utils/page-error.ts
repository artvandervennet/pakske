// On the server `fatal` only logs the error: a 4xx stays out of the log, since a list's address is its key.
export function pageErrorIsFatal(statusCode: number, inBrowser: boolean): boolean {
  return inBrowser || statusCode >= 500
}

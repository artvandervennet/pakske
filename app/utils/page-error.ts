export function pageError(statusCode: number) {
  return createError({ statusCode, fatal: pageErrorIsFatal(statusCode, import.meta.client) })
}

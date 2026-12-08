/**
 * The last entry: a proxy appends the address it saw to whatever the client sent, so it is the
 * only one a client can't make up. This assumes exactly one proxy of ours in front.
 */
export function lastForwardedFor(header: string | undefined): string | undefined {
  const entries = (header ?? '').split(',').map(entry => entry.trim()).filter(Boolean)
  return entries.at(-1)
}

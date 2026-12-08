const HOST = /^[a-z0-9.-]+(:\d+)?$/i

/** Like X-Forwarded-For, the last entry is the one a visitor can't make up. */
export function forwardedScheme(header: string | undefined): 'http' | 'https' | undefined {
  const scheme = (header ?? '').split(',').at(-1)!.trim().toLowerCase()
  return scheme === 'http' || scheme === 'https' ? scheme : undefined
}

export function httpsAddress(forwardedProto: string | undefined, host: string | undefined, path: string): string | undefined {
  if (forwardedScheme(forwardedProto) !== 'http' || !host || !HOST.test(host) || !path.startsWith('/')) return undefined
  return `https://${host.replace(/:80$/, '')}${path}`
}

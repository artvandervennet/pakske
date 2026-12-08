interface Bucket { count: number, resetAt: number }
const buckets = new Map<string, Bucket>()

function current(key: string, now: number): Bucket | undefined {
  const bucket = buckets.get(key)
  if (bucket && bucket.resetAt <= now) {
    buckets.delete(key)
    return undefined
  }
  return bucket
}

export function isLimited(key: string, limit: number): boolean {
  return (current(key, Date.now())?.count ?? 0) >= limit
}

export function countHit(key: string, windowMs: number): void {
  const now = Date.now()
  const bucket = current(key, now)
  if (bucket) bucket.count++
  else buckets.set(key, { count: 1, resetAt: now + windowMs })
  if (buckets.size > 5000) sweepHits(now)
}

export function sweepHits(now = Date.now()): number {
  for (const [key, bucket] of buckets) if (bucket.resetAt <= now) buckets.delete(key)
  return buckets.size
}

export function clearHits(key: string): void {
  buckets.delete(key)
}

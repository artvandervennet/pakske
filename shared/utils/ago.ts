export function ago(then: Date, now: Date, locale: string): string {
  const seconds = Math.min(0, Math.round((then.getTime() - now.getTime()) / 1000))
  const past = -seconds
  const words = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  if (past < 60) return words.format(0, 'second')
  if (past < 60 * 60) return words.format(Math.ceil(seconds / 60), 'minute')
  if (past < 24 * 60 * 60) return words.format(Math.ceil(seconds / (60 * 60)), 'hour')
  if (past < 7 * 24 * 60 * 60) return words.format(Math.ceil(seconds / (24 * 60 * 60)), 'day')
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }).format(then)
}

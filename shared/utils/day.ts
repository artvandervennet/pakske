/**
 * A day is written as `2026-12-27`, without a time: two of them compare as text. Which day it
 * is follows the calendar where the site's people live, so the server and every browser agree.
 */
export const DAY_ZONE = 'Europe/Brussels'

export function dayOf(moment: Date): string {
  const parts = new Intl.DateTimeFormat('en', { timeZone: DAY_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(moment)
  const part = (type: string) => parts.find(one => one.type === type)!.value
  return `${part('year')}-${part('month')}-${part('day')}`
}

export function hourOf(moment: Date): number {
  return Number(new Intl.DateTimeFormat('en', { timeZone: DAY_ZONE, hour: '2-digit', hourCycle: 'h23' }).format(moment))
}

const at = (day: string) => new Date(`${day}T00:00:00Z`)

export function isDay(text: string): boolean {
  return /^[12]\d{3}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(at(text).getTime()) && at(text).toISOString().startsWith(text)
}

export function daysUntil(day: string, today: string): number {
  return Math.round((at(day).getTime() - at(today).getTime()) / (24 * 60 * 60 * 1000))
}

export function dayWords(day: string, locale: string, format: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }): string {
  return new Intl.DateTimeFormat(locale, { ...format, timeZone: 'UTC' }).format(at(day))
}

/** The same day a month earlier, or that month's last day when it is shorter. */
export function monthBefore(day: string): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number]
  const last = new Date(Date.UTC(year, month - 1, 0)).getUTCDate()
  return new Date(Date.UTC(year, month - 2, Math.min(date, last))).toISOString().slice(0, 10)
}

/** With the year only when it isn't this one. */
export function shortDay(day: string, today: string, locale: string): string {
  return dayWords(day, locale, { day: 'numeric', month: 'long', ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) })
}

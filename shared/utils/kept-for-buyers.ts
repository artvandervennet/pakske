export const KEPT_FOR_BUYERS_DAYS = 30

export function leftListAt(removedAt: Date | null, wishDeletedAt: Date | null, listDeletedAt: Date | null): Date | null {
  const moments = [removedAt, wishDeletedAt, listDeletedAt].flatMap(moment => moment ? [moment.getTime()] : [])
  return moments.length ? new Date(Math.min(...moments)) : null
}

export function keptForBuyers(leftAt: Date, clearedAt: Date | null, now: Date): boolean {
  return clearedAt === null && now.getTime() - leftAt.getTime() < KEPT_FOR_BUYERS_DAYS * 24 * 60 * 60 * 1000
}

import { existsSync, renameSync } from 'node:fs'
import { join } from 'node:path'

const ENDS = ['', '-wal', '-shm']

/** Call it before anything opens the file. */
export function databaseFile(dir: string): string {
  const file = join(dir, 'pakske.db')
  const old = join(dir, 'wishlist.db')
  if (!existsSync(file) && existsSync(old)) {
    // The journal first: a database seen without its journal would miss the latest writes.
    for (const end of ENDS.toReversed()) {
      if (existsSync(old + end)) renameSync(old + end, file + end)
    }
  }
  return file
}

import { openDb, type Db } from '../db/client'
import { databaseFile } from '../db/file'

let db: Db | undefined

export function useDb(): Db {
  db ??= openDb(databaseFile(useRuntimeConfig().dataDir))
  return db
}

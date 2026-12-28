#!/usr/bin/env node
// Fills an empty copy of the site with made-up people, lists and gifts: `node --env-file=.env scripts/seed/seed.mjs`.
// Runs in a checkout, not in the production image. It never touches a database that exists.

import { randomBytes } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import './typescript.mjs'

const dir = resolve(process.env.NUXT_DATA_DIR || '.data')
const file = join(dir, 'pakske.db')
if (existsSync(file) || existsSync(join(dir, 'wishlist.db'))) {
  console.error(`${dir} already has a database. The example data only goes into an empty site.`)
  process.exit(1)
}

const key = process.env.NUXT_FIREBASE_API_KEY
if (!key) {
  console.error('NUXT_FIREBASE_API_KEY is empty: without it nobody could log in to the example accounts.')
  process.exit(1)
}
const emulator = process.env.NUXT_FIREBASE_AUTH_EMULATOR_HOST
const accounts = `${emulator ? `http://${emulator}/` : 'https://'}identitytoolkit.googleapis.com/v1/accounts`
const password = process.env.SEED_PASSWORD || 'testtest'

async function firebase(method, body) {
  const response = await fetch(`${accounts}:${method}?key=${encodeURIComponent(key)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...body, returnSecureToken: true }),
  })
  const answer = await response.json()
  return response.ok ? { uid: answer.localId } : { error: answer.error?.message ?? `HTTP ${response.status}` }
}

/** The project keeps its accounts when the site starts over, so most of them are there already. */
async function accountOf({ email, name }) {
  const made = await firebase('signUp', { email, password, displayName: name })
  const found = made.error?.startsWith('EMAIL_EXISTS') ? await firebase('signInWithPassword', { email, password }) : made
  if (!found.uid) throw new Error(`Firebase refused ${email}: ${found.error}`)
  return found.uid
}

const { openDb } = await import('../../server/db/client.ts')
const { fill, PEOPLE } = await import('./fill.ts')

const uids = {}
for (const person of PEOPLE) uids[person.key] = await accountOf(person)

const uploads = join(dir, 'uploads')
mkdirSync(uploads, { recursive: true })
const pictures = join(import.meta.dirname, 'pictures')
const picture = (name) => {
  const saved = `${randomBytes(16).toString('hex')}.jpg`
  copyFileSync(join(pictures, `${name}.jpg`), join(uploads, saved))
  return saved
}

// Under another name until it is whole: a site that finds half a database would keep it.
const unfinished = join(dir, 'seeding.db')
for (const old of readdirSync(dir)) if (old.startsWith('seeding.db')) rmSync(join(dir, old))
const db = openDb(unfinished)
const made = fill(db, { uids, picture })
db.$client.close()
renameSync(unfinished, file)
console.log(`Example data: ${made.people} people, ${made.lists} lists, ${made.wishes} wishes. Log in as ${PEOPLE[0].email}.`)

import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const app = join(import.meta.dirname, '../app')
const dialogs = readdirSync(app, { recursive: true, encoding: 'utf8' })
  .filter(file => file.endsWith('.vue'))
  .flatMap(file => (readFileSync(join(app, file), 'utf8').match(/<dialog\b[\s\S]*?<\/dialog>/g) ?? []).map(dialog => ({ file, dialog })))

describe('every dialog', () => {
  it('has a close button', () => {
    expect(dialogs.length).toBeGreaterThan(10)
    expect(dialogs.filter(({ dialog }) => !/<DialogClose \/>|<AppIcon name="close" \/>|close\(\)">\{\{ t\('share\.close'\)/.test(dialog)).map(({ file }) => file)).toEqual([])
  })
})

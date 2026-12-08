// The release page on GitHub is cut from CHANGELOG.md by a heading that is the version alone, so the day goes in release-dates.json.

import { readFileSync, writeFileSync } from 'node:fs'

const file = new URL('../shared/data/release-dates.json', import.meta.url)
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const changelog = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8')
const dates = JSON.parse(readFileSync(file, 'utf8'))

const released = changelog.split(/\r?\n/).some(line => line.trim() === `## ${version}`)
if (released && !dates[version]) {
  dates[version] = new Date().toISOString().slice(0, 10)
  writeFileSync(file, `${JSON.stringify(dates, null, 2)}\n`)
  console.log(`${version}: ${dates[version]}`)
}

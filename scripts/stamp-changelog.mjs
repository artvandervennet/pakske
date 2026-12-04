// Writes down the day of the release that is being prepared. Changesets puts no date in
// CHANGELOG.md, and the release page on GitHub is cut from that file by a heading that is the
// version alone, so the day goes in shared/data/release-dates.json, where the changelog page and
// its feed read it. The release workflow runs this after `changeset version`, each time it
// rewrites the "Version Packages" pull request: the day is the one that pull request last changed.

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

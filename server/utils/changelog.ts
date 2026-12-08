import dates from '../../shared/data/release-dates.json'
import { parseChangelog, type Release } from '../../shared/utils/changelog'

let releases: Promise<Release[]> | undefined

/** The build takes CHANGELOG.md along (nuxt.config.ts): the folder the server runs from has no copy of the repository. */
export function useChangelog(): Promise<Release[]> {
  releases ??= useStorage('assets:changelog').getItem('CHANGELOG.md')
    .then(markdown => parseChangelog(typeof markdown === 'string' ? markdown : '', dates))
  return releases
}

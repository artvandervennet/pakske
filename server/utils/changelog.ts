import dates from '../../shared/data/release-dates.json'
import { parseChangelog, type Release } from '../../shared/utils/changelog'

let releases: Promise<Release[]> | undefined

/**
 * The releases, from CHANGELOG.md as it was when the site was built: the build takes the file
 * along (nuxt.config.ts), because the folder the server runs from has no copy of the repository.
 * Read once; a new release is a new build.
 */
export function useChangelog(): Promise<Release[]> {
  releases ??= useStorage('assets:changelog').getItem('CHANGELOG.md')
    .then(markdown => parseChangelog(typeof markdown === 'string' ? markdown : '', dates))
  return releases
}

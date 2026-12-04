// The releases, for the changelog page. The same for everyone.
export default defineEventHandler(async () => ({ releases: await useChangelog() }))

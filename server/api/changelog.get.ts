export default defineEventHandler(async () => ({ releases: await useChangelog() }))

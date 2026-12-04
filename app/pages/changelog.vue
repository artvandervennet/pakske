<script setup lang="ts">
import { inline, releaseAnchor, type Release } from '#shared/utils/changelog'

// What changed with every release, read from CHANGELOG.md (shared/utils/changelog.ts). The lines
// are the ones written with each change, in English; the page says so in Dutch and marks them.
const { t, locale, locales } = useI18n()
const localePath = useLocalePath()

const { data } = await useFetch<{ releases: Release[] }>('/api/changelog')
const releases = computed(() => data.value?.releases ?? [])

const feed = computed(() => `${localePath('/changelog')}/feed.xml`)
const language = computed(() => locales.value.find(one => one.code === locale.value)?.language ?? locale.value)
// The day as it is written, wherever the visitor or the server is.
const day = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString(language.value, { dateStyle: 'long', timeZone: 'UTC' })

/** A release's lines under the heading each kind gets; lines of neither kind have none. */
const groups = (release: Release) => [
  { title: t('changelog.features'), entries: release.features },
  { title: t('changelog.fixes'), entries: release.fixes },
  { title: null, entries: release.other },
].filter(group => group.entries.length)

useHead({
  title: () => t('changelog.title'),
  link: () => [{ rel: 'alternate', type: 'application/rss+xml', title: t('changelog.title'), href: feed.value }],
})
usePreview(() => ({ title: t('changelog.title'), description: t('changelog.lead') }))
</script>

<template>
  <div>
    <PageHead :title="t('changelog.title')" :lead="t('changelog.lead')" />
    <div class="band wide" data-paint="1">
      <div class="inner">
        <article class="legal changelog">
          <i18n-t keypath="changelog.follow" tag="p" class="legal-updated" scope="global">
            <template #link>
              <a :href="feed">{{ t('changelog.feed') }}</a>
            </template>
          </i18n-t>
          <p v-if="!releases.length">{{ t('changelog.empty') }}</p>
          <section v-for="release in releases" :id="releaseAnchor(release.version)" :key="release.version" :aria-labelledby="`${releaseAnchor(release.version)}-title`">
            <h2 :id="`${releaseAnchor(release.version)}-title`">
              {{ release.version }}
              <time v-if="release.date" :datetime="release.date">{{ day(release.date) }}</time>
            </h2>
            <template v-for="(group, index) in groups(release)" :key="index">
              <h3 v-if="group.title">{{ group.title }}</h3>
              <ul lang="en">
                <li v-for="(entry, at) in group.entries" :key="at">
                  <template v-for="(part, piece) in inline(entry)" :key="piece">
                    <code v-if="part.kind === 'code'">{{ part.text }}</code>
                    <a v-else-if="part.kind === 'link'" :href="part.href">{{ part.text }}</a>
                    <template v-else>{{ part.text }}</template>
                  </template>
                </li>
              </ul>
            </template>
          </section>
        </article>
      </div>
    </div>
  </div>
</template>

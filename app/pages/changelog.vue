<script setup lang="ts">
import { inline, releaseAnchor, type Release } from '#shared/utils/changelog'

const { t, locale, locales } = useI18n()
const localePath = useLocalePath()

const { data } = await useFetch<{ releases: Release[], mails: boolean, following?: boolean, followingWaits?: boolean }>('/api/changelog')
const releases = computed(() => data.value?.releases ?? [])

// Only an account can follow by mail: an address typed here could be anyone's.
const waits = ref(false)
watch(data, now => (waits.value = now?.followingWaits === true), { immediate: true })

const feed = computed(() => `${localePath('/changelog')}/feed.xml`)
const language = computed(() => locales.value.find(one => one.code === locale.value)?.language ?? locale.value)
// The day as it is written, wherever the visitor or the server is.
const day = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString(language.value, { dateStyle: 'long', timeZone: 'UTC' })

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
    <PageHead :title="t('changelog.title')" :lead="t('changelog.lead')">
      <template #actions>
        <FollowList v-if="data?.following !== undefined" v-model:waits="waits" url="/api/changelog/follow" icon="mail" :label="t('follow.button')" :following="data.following" :words="{ started: t('changelog.mailStarted'), startedHint: t('changelog.mailStartedHint'), stopped: t('changelog.mailStopped') }" />
        <!-- It copies the address, which is what a feed reader asks for: a browser shows the feed as code. -->
        <artui-share copy-only :url="feed" :copied-label="t('share.feedCopied')" :manual-label="t('share.feedManual')">
          <artui-button>
            <button data-variant="secondary" type="button">
              <span class="wordings">
                <span data-artui-wording="copy"><AppIcon name="feed" />{{ t('changelog.feed') }}</span>
                <span data-artui-wording="copied"><AppIcon name="check" />{{ t('share.copiedShort') }}</span>
              </span>
            </button>
          </artui-button>
        </artui-share>
        <FollowWaits v-if="data?.following !== undefined" v-model="waits" :hint="t('changelog.mailWaitsHint')" />
      </template>
    </PageHead>
    <div class="band wide" data-paint="1">
      <div class="inner">
        <article class="legal changelog">
          <i18n-t v-if="data?.mails && data.following === undefined" keypath="changelog.mailLogin" tag="p" class="legal-updated" scope="global">
            <template #link>
              <NuxtLink :to="{ path: localePath('/login'), query: { next: localePath('/changelog') } }">{{ t('changelog.mailLoginLink') }}</NuxtLink>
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

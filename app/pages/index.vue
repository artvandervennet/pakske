<script setup lang="ts">
import type { HomeView } from '#shared/schemas/list'

const { t } = useI18n()
const localePath = useLocalePath()
const { loggedIn } = useUserSession()
const { parse } = useApiError()

useHead({ title: () => t('preview.title'), titleTemplate: null })

const origin = useSiteOrigin()
useHead(() => ({
  script: [{
    type: 'application/ld+json',
    innerHTML: JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'WebSite', 'name': t('site.name'), 'url': `${origin}/`, 'inLanguage': SITE_LANGUAGES.map(language => language.language) },
        {
          '@type': 'WebApplication',
          'name': t('site.name'),
          'url': origin + localePath('/'),
          'description': t('about.what.site'),
          'applicationCategory': 'LifestyleApplication',
          'operatingSystem': 'Web',
          'offers': { '@type': 'Offer', 'price': '0', 'priceCurrency': 'EUR' },
        },
      ],
    }),
  }],
}))

const { data: home, error: homeError, refresh } = await useFetch<HomeView>('/api/home')
const changes = useChanges(refresh)
const leaving = useLeaving()
onBeforeUnmount(leaving.seen)
const owned = computed(() => (home.value?.owned ?? []).filter(list => !leaving.hides(`list:${list.token}`)))
const opened = computed(() => (home.value?.opened ?? []).filter(list => !changes.gone(`list:${list.token}`)))
const ownedTotal = computed(() => (home.value?.ownedTotal ?? 0) - (home.value?.owned ?? []).filter(list => leaving.hides(`list:${list.token}`)).length)
const openedTotal = computed(() => (home.value?.openedTotal ?? 0) - (home.value?.opened ?? []).filter(list => changes.gone(`list:${list.token}`)).length)
const allLists = (shown: number, total: number) => (total > shown ? t('home.allListsOf', { n: total }) : t('home.allLists'))
const given = computed(() => home.value?.given ?? [])
const names = useNames()
const santa = computed(() => (home.value?.santa ?? []).filter(group => !leaving.hides(`santa:${group.token}`)))
const loadError = computed(() => (homeError.value ? parse(homeError.value).message : ''))

const { creating, createError, createList } = useNewList()

const openedTitle = ref<HTMLElement>()
const pageTitle = ref<HTMLElement>()
const { removeError, forget } = useForgetList(changes, () => openedTitle.value ?? pageTitle.value)

const showOpened = computed(() => loggedIn.value || opened.value.length > 0 || !!loadError.value)

const howSteps = ['make', 'share', 'tick', 'surprise'] as const
const moreParts = ['import', 'together', 'friends', 'santa'] as const

const paints = computed(() => {
  let paint = 0
  return {
    yours: loggedIn.value ? ++paint : 0,
    opened: showOpened.value ? ++paint : 0,
    given: given.value.length ? ++paint : 0,
    santa: santa.value.length ? ++paint : 0,
    how: loggedIn.value ? 0 : ++paint,
    more: loggedIn.value ? 0 : ++paint,
  }
})
</script>

<template>
  <div>
    <div class="band hero" data-paint="deep">
      <div class="inner">
        <!-- No white space inside the element: it would show beside the name. -->
        <h1 ref="pageTitle" tabindex="-1" data-wordmark><art-stroke pigment="stroke" seed="pakske" animate>{{ t('site.name') }}</art-stroke></h1>
        <p class="lead">{{ t('home.lead') }}</p>
        <div v-if="!loggedIn" class="actions">
          <art-button>
            <NuxtLink :to="localePath('/register')">{{ t('auth.register') }}</NuxtLink>
          </art-button>
          <art-button variant="secondary">
            <NuxtLink :to="localePath('/login')">{{ t('nav.login') }}</NuxtLink>
          </art-button>
        </div>
      </div>
      <art-drip class="band-drip" pigment="--surface" stagger flush />
    </div>

    <section v-if="loggedIn" class="band section" :data-paint="paints.yours" aria-labelledby="yours-title">
      <div class="inner">
        <div class="section-head">
          <h2 id="yours-title" class="section-title">{{ t('home.yourLists') }}</h2>
        </div>
        <div class="section-body">
          <p v-if="loadError" class="form-message">{{ loadError }}</p>
          <p v-if="leaving.refused('list')" class="form-message" role="alert">{{ leaving.refused('list') }}</p>
          <ul class="rows">
            <OwnedListRow v-for="list in owned" :key="list.token" :list="list" />
            <li>
              <QuickAdd :label="t('lists.newList')" :field-label="t('lists.newListName')" :pending="creating" :error="createError" @add="createList" />
            </li>
          </ul>
          <art-button v-if="owned.length" class="lists-all" variant="secondary">
            <NuxtLink :to="localePath('/lists')" aria-describedby="yours-title">{{ allLists(owned.length, ownedTotal) }}</NuxtLink>
          </art-button>
        </div>
      </div>
    </section>

    <section v-if="showOpened" class="band section" :data-paint="paints.opened" aria-labelledby="opened-title">
      <div class="inner">
        <div class="section-head">
          <h2 id="opened-title" ref="openedTitle" class="section-title" tabindex="-1">{{ t('home.visited') }}</h2>
        </div>
        <div class="section-body">
          <p v-if="removeError" class="form-message" role="alert">{{ removeError }}</p>
          <template v-if="opened.length">
            <ul class="rows">
              <VisitedListRow v-for="list in opened" :key="list.token" :list="list" @forget="forget" />
            </ul>
            <art-button class="lists-all" variant="secondary">
              <NuxtLink :to="{ path: localePath('/lists'), query: { tab: 'visited' } }" aria-describedby="opened-title">{{ allLists(opened.length, openedTotal) }}</NuxtLink>
            </art-button>
          </template>
          <p v-else-if="loadError" class="form-message">{{ loadError }}</p>
          <div v-else class="empty">
            <art-splatter pigment="complement" seed="none-opened" />
            <p>{{ t('lists.visitedEmpty') }}</p>
          </div>
        </div>
      </div>
    </section>

    <section v-if="given.length" class="band section" :data-paint="paints.given" aria-labelledby="given-title">
      <div class="inner">
        <div class="section-head">
          <h2 id="given-title" class="section-title">{{ t('home.given') }}</h2>
        </div>
        <div class="section-body given">
          <template v-for="(group, index) in given" :key="index">
            <h3 :id="`given-for-${index}`" class="given-for">{{ group.names.length ? t('home.givenFor', { names: names(group.names) }) : t('home.givenForNobody') }}</h3>
            <ul class="rows" :aria-labelledby="`given-for-${index}`">
              <GivenRow v-for="wish in group.wishes" :key="wish.id" :wish="wish" />
            </ul>
          </template>
        </div>
      </div>
    </section>

    <section v-if="santa.length" class="band section" :data-paint="paints.santa" aria-labelledby="santa-title">
      <div class="inner">
        <div class="section-head">
          <h2 id="santa-title" class="section-title">{{ t('santa.title') }}</h2>
        </div>
        <div class="section-body">
          <p v-if="leaving.refused('santa')" class="form-message" role="alert">{{ leaving.refused('santa') }}</p>
          <ul class="rows">
            <SantaGroupRow v-for="group in santa" :key="group.token" :group="group" />
          </ul>
          <art-button class="lists-all" variant="secondary">
            <NuxtLink :to="localePath('/santa')">{{ t('santa.all') }}</NuxtLink>
          </art-button>
        </div>
      </div>
    </section>

    <template v-if="!loggedIn">
      <section class="band section" :data-paint="paints.how" aria-labelledby="how-title">
        <div class="inner">
          <div class="section-head">
            <h2 id="how-title" class="section-title">{{ t('landing.how.title') }}</h2>
            <p class="intro">{{ t('landing.how.intro') }}</p>
          </div>
          <div class="section-body">
            <ol class="card-grid landing-cards landing-steps">
              <li v-for="step in howSteps" :key="step" class="card">
                <h3 class="landing-card-title">{{ t(`landing.how.${step}.title`) }}</h3>
                <p>{{ t(`landing.how.${step}.text`) }}</p>
              </li>
            </ol>
          </div>
        </div>
      </section>

      <section class="band section" :data-paint="paints.more" aria-labelledby="more-title">
        <div class="inner">
          <div class="section-head">
            <h2 id="more-title" class="section-title">{{ t('landing.more.title') }}</h2>
          </div>
          <div class="section-body">
            <ul class="card-grid landing-cards">
              <li v-for="part in moreParts" :key="part" class="card">
                <h3 class="landing-card-title">{{ t(`landing.more.${part}.title`) }}</h3>
                <p>{{ t(`landing.more.${part}.text`) }}</p>
              </li>
            </ul>
          </div>
        </div>
      </section>

      <section class="band section" data-paint="deep" aria-labelledby="start-title">
        <div class="inner">
          <div class="section-head">
            <h2 id="start-title" class="section-title">{{ t('landing.start.title') }}</h2>
          </div>
          <div class="section-body longform">
            <p>{{ t('landing.start.text') }}</p>
            <div class="actions landing-actions">
              <art-button>
                <NuxtLink :to="localePath('/register')">{{ t('auth.register') }}</NuxtLink>
              </art-button>
              <art-button variant="secondary">
                <NuxtLink :to="localePath('/about')">{{ t('landing.start.about') }}</NuxtLink>
              </art-button>
            </div>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

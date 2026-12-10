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
const names = useNames()

// A mark shows at the press, and the request goes out behind it: `changes` holds what was
// asked for until the page's answer agrees.
const giving = computed(() => (home.value?.given ?? []).map((group, key) => ({
  key,
  names: group.names,
  wishes: group.wishes.map(wish => ({ ...wish, inHand: changes.shown(`given:${wish.id}`, wish.inHand) })),
  own: group.own
    .filter(gift => !changes.gone(`gift-gone:${gift.id}`))
    .map(gift => ({ ...gift, inHand: changes.shown(`gift:${gift.id}`, gift.inHand) })),
})))
const givenBought = computed(() => giving.value.flatMap(group => [...group.wishes, ...group.own]).map(gift => gift.inHand))

type GivenFilter = 'all' | 'toBuy' | 'bought'
const givenFilter = ref<GivenFilter>('all')
const givenFilters = computed(() => [
  { id: 'all' as const, label: t('home.filterAll'), count: givenBought.value.length },
  { id: 'toBuy' as const, label: t('home.filterToBuy'), count: givenBought.value.filter(bought => !bought).length },
  { id: 'bought' as const, label: t('home.filterBought'), count: givenBought.value.filter(bought => bought).length },
])
// What was marked or written down since the filter was chosen stays in view until the next
// choice: a row that left at the press would take the box, and the focus on it, along.
const givenKept = ref(new Set<string>())
const fitsFilter = (key: string, inHand: boolean) =>
  givenFilter.value === 'all' || (givenFilter.value === 'bought') === inHand || givenKept.value.has(key)
const given = computed(() => giving.value
  .map(group => ({
    ...group,
    wishes: group.wishes.filter(wish => fitsFilter(`given:${wish.id}`, wish.inHand)),
    own: group.own.filter(gift => fitsFilter(`gift:${gift.id}`, gift.inHand)),
  }))
  .filter(group => group.wishes.length + group.own.length > 0))
// The names someone already gives to, to pick from when they write something down.
const givenNames = computed(() => [...new Set(giving.value.flatMap(group => (group.names.length === 1 ? group.names : [])))])

const filterButtons = useTemplateRef<HTMLButtonElement[]>('filterButton')
function showGiven(next: GivenFilter) {
  givenFilter.value = next
  givenKept.value = new Set()
}
function onFilterKey(event: KeyboardEvent) {
  const last = givenFilters.value.length - 1
  const at = givenFilters.value.findIndex(({ id }) => id === givenFilter.value)
  const to = { ArrowRight: at === last ? 0 : at + 1, ArrowLeft: at === 0 ? last : at - 1, Home: 0, End: last }[event.key]
  if (to === undefined) return
  event.preventDefault()
  showGiven(givenFilters.value[to]!.id)
  filterButtons.value?.[to]?.focus()
}

const givenTitle = ref<HTMLElement>()
const givenError = ref('')
async function markBought(key: string, path: string, inHand: boolean) {
  givenError.value = ''
  givenKept.value.add(key)
  const failure = await changes.change(key, inHand, value => $fetch(path, { method: 'PUT', body: { inHand: value } }))
  if (failure !== null) givenError.value = parse(failure).message
}
async function deleteGift(id: number) {
  givenError.value = ''
  const done = changes.change(`gift-gone:${id}`, true, () => $fetch(`/api/home/gifts/${id}`, { method: 'DELETE' }).catch(notFoundIsDone))
  await nextTick()
  if (!document.activeElement || document.activeElement === document.body) givenTitle.value?.focus()
  const failure = await done
  if (failure !== null) givenError.value = parse(failure).message
}
async function onGiftAdded(gift: { id: number }) {
  givenKept.value.add(`gift:${gift.id}`)
  await changes.reload()
}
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
    given: loggedIn.value ? ++paint : 0,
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

    <section v-if="loggedIn" class="band section" :data-paint="paints.given" aria-labelledby="given-title">
      <div class="inner">
        <div class="section-head">
          <h2 id="given-title" ref="givenTitle" class="section-title" tabindex="-1">{{ t('home.given') }}</h2>
        </div>
        <div class="section-body given">
          <p v-if="givenError" class="form-message" role="alert">{{ givenError }}</p>
          <p v-if="!givenBought.length" class="lists-none">{{ t('home.givenHint') }}</p>
          <template v-else>
            <div class="tabs" role="tablist" :aria-label="t('home.filter')" @keydown="onFilterKey">
              <button
                v-for="item in givenFilters"
                :id="`given-tab-${item.id}`"
                :key="item.id"
                ref="filterButton"
                type="button"
                role="tab"
                aria-controls="given-panel"
                :aria-selected="item.id === givenFilter"
                :tabindex="item.id === givenFilter ? 0 : -1"
                @click="showGiven(item.id)"
              >
                {{ item.label }} ({{ item.count }})
              </button>
            </div>
            <div id="given-panel" class="given-panel" role="tabpanel" :aria-labelledby="`given-tab-${givenFilter}`" :tabindex="given.length ? undefined : 0">
              <p v-if="!given.length" class="lists-none">{{ t(givenFilter === 'bought' ? 'home.noneBought' : 'home.noneToBuy') }}</p>
              <template v-for="group in given" :key="group.key">
                <div class="given-head">
                  <h3 :id="`given-for-${group.key}`" class="given-for">{{ group.names.length ? t('home.givenFor', { names: names(group.names) }) : t('home.givenForNobody') }}</h3>
                  <!-- Each box is named with its gift; this is the same word for the eye, where a narrow row has no room for it. -->
                  <span class="bought-title" aria-hidden="true">{{ t('home.bought') }}</span>
                </div>
                <ul class="rows" :aria-labelledby="`given-for-${group.key}`">
                  <GivenRow
                    v-for="wish in group.wishes"
                    :key="wish.id"
                    :wish="wish"
                    @mark="inHand => markBought(`given:${wish.id}`, `/api/home/given/${wish.id}`, inHand)"
                  />
                  <OwnGiftRow
                    v-for="gift in group.own"
                    :key="`own-${gift.id}`"
                    :gift="gift"
                    @mark="inHand => markBought(`gift:${gift.id}`, `/api/home/gifts/${gift.id}`, inHand)"
                    @delete="deleteGift(gift.id)"
                  />
                </ul>
              </template>
            </div>
          </template>
          <OwnGiftAdd :names="givenNames" @added="onGiftAdded" />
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

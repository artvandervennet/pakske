<script setup lang="ts">
import type { HomeView, SkippedPerson, ToFindPerson } from '#shared/schemas/list'
import { givingLines, givingProgress, lineNamed, type GivingLine, type GivingState } from '#shared/utils/giving'

const { t } = useI18n()
const localePath = useLocalePath()
const { loggedIn } = useUserSession()
const { parse } = useApiError()
const undo = useUndo()

useHead({ title: () => t('preview.title'), titleTemplate: null })

const origin = useSiteOrigin()
useHead(() => ({
  script: [{
    type: 'application/ld+json',
    innerHTML: JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        // A second choice for the site name Google shows, for when it won't take "Pakske": another site may already go by it.
        { '@type': 'WebSite', 'name': t('site.name'), 'alternateName': [new URL(origin).host], 'url': `${origin}/`, 'inLanguage': SITE_LANGUAGES.map(language => language.language) },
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
const giving = computed(() => (home.value?.given ?? []).map(group => ({
  names: group.names,
  wishes: group.wishes.map(wish => ({ ...wish, inHand: changes.shown(`given:${wish.id}`, wish.inHand) })),
  ideas: group.ideas.map(idea => ({ ...idea, inHand: changes.shown(`idea:${idea.id}`, idea.inHand) })),
  own: group.own
    .filter(gift => !changes.gone(`gift-gone:${gift.id}`))
    .map(gift => ({ ...gift, inHand: changes.shown(`gift:${gift.id}`, gift.inHand) })),
})))

// Who there is nothing for yet. Someone taken off goes at the press, until the page's answer
// says the same.
const toFindKey = (person: ToFindPerson) => `to-find:${person.kind}:${person.id}`
const toFindAll = computed(() => home.value?.toFind.people ?? [])
const toFind = computed(() => toFindAll.value.filter(person => !changes.gone(toFindKey(person))))

// One line per person. A line keeps the place it had when the page first showed it: a box
// that is ticked would otherwise take its line, and the focus on it, to another place. A
// line that went and comes back is new, and gets the place of what it is then.
const heldStates = new Map<string, GivingState>()
const people = computed(() => {
  const lines = givingLines(giving.value, toFind.value, heldStates)
  const here = new Set(lines.map(line => line.key))
  for (const key of heldStates.keys()) if (!here.has(key)) heldStates.delete(key)
  for (const line of lines) if (!heldStates.has(line.key)) heldStates.set(line.key, line.state)
  return lines
})
const progress = computed(() => {
  const counts = givingProgress(people.value)
  const share = (part: number) => `${part * 100}%`
  return { ...counts, boughtShare: share(counts.boughtShare), foundShare: share(counts.foundShare) }
})
const lineLabel = (line: GivingLine) => (line.names.length ? names(line.names) : t('home.givenForNobody'))
const lineRefs = new Map<string, { show: () => Promise<void> }>()
function keepLine(key: string, line: unknown) {
  if (line) lineRefs.set(key, line as { show: () => Promise<void> })
  else lineRefs.delete(key)
}

// A line that is added later comes in with a motion; the ones the page starts with don't, so
// the mark is set only once those are drawn.
const givenLive = ref(false)
onMounted(() => requestAnimationFrame(() => requestAnimationFrame(() => (givenLive.value = true))))

const givenTitle = ref<HTMLElement>()
const givenError = ref('')
async function markBought(key: string, path: string, inHand: boolean) {
  givenError.value = ''
  const failure = await changes.change(key, inHand, value => $fetch(path, { method: 'PUT', body: { inHand: value } }))
  if (failure !== null) givenError.value = parse(failure).message
}
async function deleteGift(id: number) {
  const title = giving.value.flatMap(group => group.own).find(gift => gift.id === id)?.title ?? ''
  givenError.value = ''
  const done = changes.change(`gift-gone:${id}`, true, () => undo.hold(t('undo.gone', { title }),
    () => $fetch(`/api/home/gifts/${id}`, { method: 'DELETE', keepalive: true }).catch(notFoundIsDone)))
  await nextTick()
  if (!document.activeElement || document.activeElement === document.body) givenTitle.value?.focus()
  const failure = await done
  if (failure !== null) givenError.value = parse(failure).message
}
async function removeToFind(person: ToFindPerson) {
  givenError.value = ''
  const path = person.kind === 'name' ? `/api/home/to-find/names/${person.id}` : `/api/home/to-find/skipped/${person.id}`
  const done = changes.change(toFindKey(person), true, () => undo.hold(t('undo.gone', { title: person.name }),
    () => $fetch(path, { method: person.kind === 'name' ? 'DELETE' : 'PUT', keepalive: true }).catch(notFoundIsDone)))
  await nextTick()
  if (!document.activeElement || document.activeElement === document.body) givenTitle.value?.focus()
  const failure = await done
  if (failure !== null) givenError.value = parse(failure).message
}

// Whom they took off, to put back by name: the ones the page's answer names, and the ones
// taken off since.
const removed = computed(() => [
  ...(home.value?.toFind.skipped ?? []),
  ...toFindAll.value.filter(person => person.kind === 'person' && changes.gone(toFindKey(person))).map(({ id, name }) => ({ id, name })),
])
const personError = ref('')
async function addPerson(name: string) {
  personError.value = ''
  // Someone who has a line already, alone or with someone else, is shown there and is not
  // added a second time.
  const same = lineNamed(people.value, name)
  if (same) {
    await lineRefs.get(same.key)?.show()
    return true
  }
  try {
    // The same name may still be on its way out.
    await changes.settled()
    await $fetch('/api/home/to-find/names', { method: 'POST', body: { name } })
    await changes.reload()
    return true
  }
  catch (error) {
    personError.value = parse(error).message
    return false
  }
}
async function putBack(person: SkippedPerson) {
  personError.value = ''
  try {
    // Taking that person off may still be on its way.
    await changes.settled()
    await $fetch(`/api/home/to-find/skipped/${person.id}`, { method: 'DELETE' })
    await changes.reload()
    return true
  }
  catch (error) {
    personError.value = parse(error).message
    return false
  }
}
const deadlines = computed(() => (home.value?.deadlines ?? []).map(gift => ({ ...gift, used: changes.shown(`used:${gift.id}`, gift.used) })))
const deadlineError = ref('')
async function markUsed(id: string, used: boolean) {
  deadlineError.value = ''
  const failure = await changes.change(`used:${id}`, used, value => $fetch(`/api/received/${id}`, { method: 'PATCH', body: { used: value } }))
  if (failure !== null) deadlineError.value = parse(failure).message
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
    deadlines: deadlines.value.length ? ++paint : 0,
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
        <h1 ref="pageTitle" tabindex="-1" data-wordmark><span class="stroke" data-pigment="stroke" data-animate>{{ t('site.name') }}</span></h1>
        <p class="lead">{{ t('home.lead') }}</p>
        <div v-if="!loggedIn" class="actions">
          <NuxtLink class="button" :to="localePath('/register')">{{ t('auth.register') }}</NuxtLink>
          <NuxtLink class="button" data-variant="secondary" :to="localePath('/login')">{{ t('nav.login') }}</NuxtLink>
        </div>
      </div>
      <span class="drip band-drip" data-pigment="surface"></span>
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
          <NuxtLink v-if="owned.length" class="button lists-all" data-variant="secondary" :to="localePath('/lists')" aria-describedby="yours-title">{{ allLists(owned.length, ownedTotal) }}</NuxtLink>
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
            <NuxtLink class="button lists-all" data-variant="secondary" :to="{ path: localePath('/lists'), query: { tab: 'visited' } }" aria-describedby="opened-title">{{ allLists(opened.length, openedTotal) }}</NuxtLink>
          </template>
          <p v-else-if="loadError" class="form-message">{{ loadError }}</p>
          <div v-else class="empty">
            <span class="splatter" data-pigment="complement"></span>
            <p>{{ t('lists.visitedEmpty') }}</p>
          </div>
        </div>
      </div>
    </section>

    <section v-if="deadlines.length || deadlineError" class="band section" :data-paint="paints.deadlines || 1" aria-labelledby="deadlines-title">
      <div class="inner">
        <div class="section-head">
          <h2 id="deadlines-title" class="section-title">{{ t('got.deadlines') }}</h2>
        </div>
        <div class="section-body">
          <p v-if="deadlineError" class="form-message" role="alert">{{ deadlineError }}</p>
          <ul class="rows">
            <DeadlineRow v-for="gift in deadlines" :key="gift.id" :gift="gift" @used="used => markUsed(gift.id, used)" />
          </ul>
          <NuxtLink class="button lists-all" data-variant="secondary" :to="localePath('/received')">{{ t('got.all') }}</NuxtLink>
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
          <p v-if="!people.length" class="lists-none">{{ t('home.givenHint') }}</p>
          <template v-else>
            <p class="given-progress">
              <span>{{ t('home.lineCount', { bought: progress.bought, total: progress.total }) }}</span>
              <span class="given-progress-left">{{ progress.nothing ? t('home.progressLeft', progress.nothing) : t('home.progressDone') }}</span>
            </p>
            <!-- The numbers are in the sentence above; the bar and its legend are the same for the eye. -->
            <div class="given-bar" aria-hidden="true">
              <span class="bought" :style="{ inlineSize: progress.boughtShare }" />
              <span class="found" :style="{ inlineSize: progress.foundShare }" />
            </div>
            <p class="given-legend" aria-hidden="true">
              <span class="bought">{{ t('home.legendBought') }}</span>
              <span class="found">{{ t('home.legendFound') }}</span>
              <span>{{ t('home.toFindNothing') }}</span>
            </p>
            <ul class="rows given-people" :class="{ live: givenLive }">
              <PersonLine
                v-for="line in people"
                :key="line.key"
                :ref="one => keepLine(line.key, one)"
                :line="line"
                :label="lineLabel(line)"
                :reload="changes.reload"
                @mark="markBought"
                @delete-gift="deleteGift"
                @remove="line.person && removeToFind(line.person)"
              />
            </ul>
          </template>
          <PersonAdd :removed="removed" :error="personError" :add="addPerson" :back="putBack" @closed="personError = ''" />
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
          <NuxtLink class="button lists-all" data-variant="secondary" :to="localePath('/santa')">{{ t('santa.all') }}</NuxtLink>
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
              <NuxtLink class="button" :to="localePath('/register')">{{ t('auth.register') }}</NuxtLink>
              <NuxtLink class="button" data-variant="secondary" :to="localePath('/about')">{{ t('landing.start.about') }}</NuxtLink>
            </div>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

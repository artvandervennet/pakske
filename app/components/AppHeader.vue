<script setup lang="ts">
const { t, locale } = useI18n()
const localePath = useLocalePath()
const { loggedIn, user, clear } = useUserSession()
const { unseen } = useNotices()
const route = useRoute()

const loginLink = computed(() => {
  const login = localePath('/login')
  const onAuthPage = [login, localePath('/register')].includes(route.path)
  const next = onAuthPage ? route.query.next : route.fullPath === localePath('/') ? undefined : route.fullPath
  return { path: login, query: typeof next === 'string' ? { next } : {} }
})

// <art-header> reads its links and its actions once, when it connects. A new key makes Vue
// replace the element when the person or the language changes.
const headerKey = computed(() => `${user.value?.id ?? 'anon'}-${locale.value}`)

const noticesHost = useTemplateRef<{ toggle: (from: HTMLElement) => void, open: boolean }>('noticesHost')
const bellName = computed(() => (unseen.value > 0 ? `${t('nav.notices')}, ${t('nav.newNotices', { n: unseen.value }, unseen.value)}` : t('nav.notices')))

const header = useTemplateRef<HTMLElement & { open?: (yes: boolean) => void }>('header')
watch(() => route.fullPath, () => header.value?.open?.(false))

async function logout() {
  await clear()
  // A full reload, so nothing a buyer saw stays in memory for the next person at this computer.
  window.location.assign(localePath('/'))
}
</script>

<template>
  <art-header ref="header" :key="headerKey" role="banner" :label="t('nav.label')" data-paint="deep" :nofold="loggedIn ? undefined : ''">
    <NuxtLink slot="wordmark" :to="localePath('/')">{{ t('site.name') }}</NuxtLink>
    <NuxtLink :to="localePath('/lists')">{{ t('nav.lists') }}</NuxtLink>
    <NuxtLink v-if="user" :to="localePath('/friends')">{{ t('nav.friends') }}</NuxtLink>
    <NuxtLink v-if="user" :to="localePath('/santa')">{{ t('nav.santa') }}</NuxtLink>
    <NuxtLink v-if="user" :to="localePath('/settings')">{{ t('nav.settings') }}</NuxtLink>
    <button
      v-if="loggedIn"
      slot="actions"
      type="button"
      class="bell"
      style="anchor-name: --bell"
      :aria-label="bellName"
      aria-haspopup="dialog"
      :aria-expanded="noticesHost?.open ? 'true' : 'false'"
      @click="noticesHost?.toggle($event.currentTarget as HTMLElement)"
    >
      <AppIcon name="bell" />
      <span v-if="unseen > 0" class="bell-dot" aria-hidden="true" />
    </button>
    <art-button v-if="loggedIn" slot="actions" fold size="s" variant="secondary">
      <button type="button" @click="logout">{{ t('nav.logout') }}</button>
    </art-button>
    <art-button v-else slot="actions" size="s">
      <NuxtLink :to="loginLink">{{ t('nav.login') }}</NuxtLink>
    </art-button>
  </art-header>
  <NoticesHost v-if="loggedIn" ref="noticesHost" />
</template>

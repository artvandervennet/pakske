<script setup lang="ts">
import { paintHeader } from '@vandervennet/gesso/components/header.js'

const { t } = useI18n()
const localePath = useLocalePath()
const { loggedIn, user, clear } = useUserSession()
const { unseen } = useNotices()
const route = useRoute()
const undo = useUndo()

const loginLink = computed(() => {
  const login = localePath('/login')
  const onAuthPage = [login, localePath('/register')].includes(route.path)
  const next = onAuthPage ? route.query.next : route.fullPath === localePath('/') ? undefined : route.fullPath
  return { path: login, query: typeof next === 'string' ? { next } : {} }
})

const noticesHost = useTemplateRef<{ toggle: (from: HTMLElement) => void, open: boolean }>('noticesHost')
const bellName = computed(() => (unseen.value > 0 ? `${t('nav.notices')}, ${t('nav.newNotices', { n: unseen.value }, unseen.value)}` : t('nav.notices')))

// Gesso paints the header as the page scrolls under it: its paint, its drips and the title that
// flies up into the wordmark. It only reads the page, so it starts once the header is there.
const header = useTemplateRef<HTMLElement>('header')
let stopPainting: (() => void) | undefined
onMounted(() => {
  if (header.value) stopPainting = paintHeader(header.value)
})
onBeforeUnmount(() => stopPainting?.())

async function logout() {
  await undo.commit()
  await clear()
  // A full reload, so nothing a buyer saw stays in memory for the next person at this computer.
  window.location.assign(localePath('/'))
}
</script>

<template>
  <header ref="header" class="header" data-paint="deep">
    <NuxtLink class="wordmark" :to="localePath('/')">{{ t('site.name') }}</NuxtLink>
    <artui-nav :class="{ 'never-folds': !loggedIn }">
      <nav :aria-label="t('nav.label')">
        <button type="button" commandfor="header-links" command="--toggle">{{ t('nav.menu') }}</button>
        <ul id="header-links">
          <li><NuxtLink :to="localePath('/lists')">{{ t('nav.lists') }}</NuxtLink></li>
          <li v-if="user"><NuxtLink :to="localePath('/received')">{{ t('nav.received') }}</NuxtLink></li>
          <li v-if="user"><NuxtLink :to="localePath('/friends')">{{ t('nav.friends') }}</NuxtLink></li>
          <li v-if="user"><NuxtLink :to="localePath('/santa')">{{ t('nav.santa') }}</NuxtLink></li>
          <li v-if="user"><NuxtLink :to="localePath('/settings')">{{ t('nav.settings') }}</NuxtLink></li>
          <li v-if="loggedIn" data-fold>
            <artui-button>
              <button type="button" data-variant="secondary" data-size="s" @click="logout">{{ t('nav.logout') }}</button>
            </artui-button>
          </li>
        </ul>
      </nav>
    </artui-nav>
    <div class="actions">
      <button
        v-if="loggedIn"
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
      <NuxtLink v-else class="button" data-size="s" :to="loginLink">{{ t('nav.login') }}</NuxtLink>
    </div>
  </header>
  <NoticesHost v-if="loggedIn" ref="noticesHost" />
</template>

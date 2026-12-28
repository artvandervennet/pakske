<script setup lang="ts">
const props = defineProps<{ mails: boolean, me: { email: string, confirmed: boolean, holidayMail: boolean, holidayMailWaits: boolean, changelogMail: boolean, noticeMail: boolean, follows: { token: string, title: string, owners: string[] }[] } }>()
const emit = defineEmits<{ changed: [] }>()

const { t, locale } = useI18n()
const { parse } = useApiError()
const names = useNames()

const holiday = ref(props.me.holidayMail)
const changelog = ref(props.me.changelogMail)
const unread = ref(props.me.noticeMail)
// As they were when the page opened: a list switched off stays, so it can go back on.
const follows = ref(props.me.follows.map(list => ({ ...list, on: true })))
const waits = computed(() => !props.me.confirmed && (props.me.holidayMailWaits || changelog.value || unread.value))
const busy = ref(false)
const said = ref('')
const problem = ref('')

async function change(work: () => Promise<string>, back?: () => void) {
  if (busy.value) return back?.()
  busy.value = true
  said.value = ''
  problem.value = ''
  try {
    said.value = await work()
    emit('changed')
  }
  catch (error) {
    back?.()
    problem.value = parse(error).message
  }
  finally {
    busy.value = false
  }
}

function onHoliday(event: Event) {
  const input = event.target as HTMLInputElement
  const on = input.checked
  return change(async () => {
    await $fetch('/api/me', { method: 'PATCH', body: { holidayMail: on, locale: locale.value } })
    holiday.value = on
    return t(on ? 'settings.holidayOn' : 'settings.holidayOff')
  }, () => (input.checked = !on))
}

function onUnread(event: Event) {
  const input = event.target as HTMLInputElement
  const on = input.checked
  return change(async () => {
    await $fetch('/api/me', { method: 'PATCH', body: { noticeMail: on, locale: locale.value } })
    unread.value = on
    return t(on ? 'settings.noticeMailOn' : 'settings.noticeMailOff')
  }, () => (input.checked = !on))
}

function onChangelog(event: Event) {
  const input = event.target as HTMLInputElement
  const on = input.checked
  return change(async () => {
    if (on) await $fetch('/api/changelog/follow', { method: 'PUT', body: { locale: locale.value } })
    else await $fetch('/api/changelog/follow', { method: 'DELETE' })
    changelog.value = on
    return t(on ? 'settings.changelogOn' : 'settings.changelogOff')
  }, () => (input.checked = !on))
}

function onFollow(list: { token: string, title: string, on: boolean }, event: Event) {
  const input = event.target as HTMLInputElement
  const on = input.checked
  return change(async () => {
    const url = `/api/lists/${list.token}/follow`
    if (on) await $fetch(url, { method: 'PUT', body: { locale: locale.value } })
    else await $fetch(url, { method: 'DELETE' })
    list.on = on
    return t(on ? 'settings.followOn' : 'settings.followOff', { title: list.title })
  }, () => (input.checked = !on))
}

const confirmAgain = () => change(async () => {
  const { confirmed } = await $fetch<{ confirmed: boolean }>('/api/me/confirm-mail', { method: 'POST', body: { locale: locale.value } })
  return confirmed ? t('settings.mailConfirmed') : t('settings.confirmSent', { email: props.me.email })
})
</script>

<template>
  <section class="settings-section" aria-labelledby="mails-title">
    <div class="settings-head">
      <h2 id="mails-title" class="settings-heading">{{ t('settings.mailsTitle') }}</h2>
      <p class="settings-intro">{{ t('settings.mailsIntro') }}</p>
    </div>
    <div v-if="waits" class="mail-waits">
      <p>{{ t('settings.mailWaits', { email: me.email }) }}</p>
      <artui-button>
        <button data-variant="secondary" data-size="s" type="button" :aria-disabled="busy || undefined" @click="confirmAgain">{{ t('settings.confirmAgain') }}</button>
      </artui-button>
    </div>
    <div class="switch-field">
      <label class="switch">
        <input type="checkbox" role="switch" :checked="holiday" :aria-busy="busy || undefined" aria-describedby="holiday-hint" @change="onHoliday">
        {{ t('settings.holidayMail') }}
      </label>
      <p id="holiday-hint" class="switch-hint">{{ t('settings.holidayMailHint') }}</p>
    </div>
    <div class="switch-field">
      <label class="switch">
        <input type="checkbox" role="switch" :checked="changelog" :aria-busy="busy || undefined" aria-describedby="changelog-hint" @change="onChangelog">
        {{ t('settings.changelogMail') }}
      </label>
      <p id="changelog-hint" class="switch-hint">{{ t('settings.changelogMailHint') }}</p>
    </div>
    <div class="mail-follows" role="group" aria-labelledby="follows-title">
      <h3 id="follows-title">{{ t('settings.followsTitle') }}</h3>
      <p v-if="!follows.length" class="settings-intro">{{ t('settings.followsNone') }}</p>
      <div v-for="list in follows" :key="list.token" class="switch-field">
        <label class="switch">
          <input type="checkbox" role="switch" :checked="list.on" :aria-busy="busy || undefined" :aria-describedby="`follow-${list.token}`" @change="onFollow(list, $event)">
          {{ list.title }}
        </label>
        <p :id="`follow-${list.token}`" class="switch-hint">{{ t('settings.followOf', { names: names(list.owners) }) }}</p>
      </div>
    </div>
    <p v-if="problem" class="form-message" role="alert">{{ problem }}</p>
    <p class="form-message" role="status">{{ said }}</p>
  </section>
</template>

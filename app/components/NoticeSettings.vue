<script setup lang="ts">
import { toast } from '~/components/ui/toast-element'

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

// Said where it is seen: the words that ask for it stay until the link was followed.
const confirmAgain = () => change(async () => {
  const { confirmed } = await $fetch<{ confirmed: boolean }>('/api/me/confirm-mail', { method: 'POST', body: { locale: locale.value } })
  const done = confirmed ? t('settings.mailConfirmed') : t('settings.confirmSent', { email: props.me.email })
  toast.show({ type: 'success', title: done })
  return ''
})
</script>

<template>
  <section id="notices" class="band section" data-paint="2" aria-labelledby="notices-title">
    <div class="inner">
      <div class="section-head">
        <h2 id="notices-title" class="section-title">{{ t('settings.noticesTitle') }}</h2>
        <p v-if="mails" class="settings-lead">{{ t('settings.mailsIntro') }}</p>
      </div>
      <div class="section-body settings-body">
        <template v-if="mails">
          <h3 id="mails-title" class="settings-sub">{{ t('settings.mailsTitle') }}</h3>
          <div v-if="waits" class="mail-waits">
            <AppIcon name="mail" />
            <p>{{ t('settings.mailWaits', { email: me.email }) }}</p>
            <artui-button>
              <button data-variant="secondary" data-size="s" type="button" :aria-disabled="busy || undefined" @click="confirmAgain">{{ t('settings.confirmAgain') }}</button>
            </artui-button>
          </div>
          <ul class="rows" aria-labelledby="mails-title">
            <SettingSwitch :label="t('settings.noticeMail')" :hint="t('settings.noticeMailHint')" :checked="unread" :busy="busy" @change="onUnread" />
            <SettingSwitch :label="t('settings.holidayMail')" :hint="t('settings.holidayMailHint')" :checked="holiday" :busy="busy" @change="onHoliday" />
            <SettingSwitch :label="t('settings.changelogMail')" :hint="t('settings.changelogMailHint')" :checked="changelog" :busy="busy" @change="onChangelog" />
          </ul>
        </template>
        <h3 id="follows-title" class="settings-sub">{{ t('settings.followsTitle') }}</h3>
        <p v-if="!follows.length" class="muted">{{ t('settings.followsNone') }}</p>
        <ul v-else class="rows" aria-labelledby="follows-title">
          <SettingSwitch v-for="list in follows" :key="list.token" :label="list.title" :hint="t('settings.followOf', { names: names(list.owners) })" :checked="list.on" :busy="busy" @change="onFollow(list, $event)" />
        </ul>
        <p v-if="problem" class="form-message" role="alert">{{ problem }}</p>
        <p class="visually-hidden" role="status">{{ said }}</p>
      </div>
    </div>
  </section>
</template>

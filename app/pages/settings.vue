<script setup lang="ts">
import { toast } from '~/components/ui/toast-element'

definePageMeta({ middleware: 'auth' })

const { t, te, locale } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const { fetch: refreshSession } = useUserSession()
const { parse } = useApiError()

useHead({ title: () => t('settings.title') })

const { data: me, refresh: refreshMe } = await useFetch('/api/me')
const { data: options } = await useFetch('/api/auth/options', { key: 'auth-options' })

const hasPassword = computed(() => me.value?.hasPassword !== false)

const displayName = ref(me.value?.displayName ?? '')

const nameChanges = useChanges(refreshMe)
const nameDialog = useTemplateRef('nameDialog')
const passwordDialog = useTemplateRef('passwordDialog')
const googleDialog = useTemplateRef('googleDialog')
const profileForm = ref<HTMLFormElement>()
const profileMessage = ref('')
const profileErrors = ref<Record<string, string>>({})
const profile = { form: profileForm, message: profileMessage, errors: profileErrors, run: saveName }

async function saveName() {
  profileMessage.value = ''
  profileErrors.value = {}
  const failure = await nameChanges.change('displayName', displayName.value,
    value => $fetch('/api/me', { method: 'PATCH', body: { displayName: value } }))
  if (failure === null) {
    await refreshSession()
    nameDialog.value?.close()
    toast.show({ type: 'success', title: t('settings.saved') })
    return
  }
  const parsed = parse(failure)
  profileMessage.value = parsed.message
  profileErrors.value = parsed.fields
  await nextTick()
  profileForm.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
}

function openName() {
  displayName.value = me.value?.displayName ?? ''
  profileMessage.value = ''
  profileErrors.value = {}
}

const newEmail = ref('')
const emailPassword = ref('')
const emailSent = ref('')
const emailTaken = ref(false)

const emailChange = useForm(async () => {
  emailSent.value = ''
  emailTaken.value = false
  const email = newEmail.value.trim()
  try {
    await $fetch('/api/me/email', {
      method: 'POST',
      body: { email, locale: locale.value, ...(hasPassword.value ? { currentPassword: emailPassword.value } : {}) },
    })
  }
  catch (error) {
    emailTaken.value = parse(error).code === 'email_taken'
    throw error
  }
  newEmail.value = ''
  emailPassword.value = ''
  emailSent.value = t('settings.emailSent', { email })
})

function openEmail() {
  newEmail.value = ''
  emailPassword.value = ''
  emailSent.value = ''
  emailTaken.value = false
  emailChange.message.value = ''
  emailChange.errors.value = {}
}

const currentPassword = ref('')
const newPassword = ref('')

const password = useForm(async () => {
  await $fetch('/api/me/password', { method: 'PUT', body: { currentPassword: currentPassword.value, newPassword: newPassword.value } })
  currentPassword.value = ''
  newPassword.value = ''
  passwordDialog.value?.close()
  toast.show({ type: 'success', title: t('settings.passwordSaved') })
})

const mailSent = ref('')
const passwordMail = useForm(async () => {
  mailSent.value = ''
  await $fetch('/api/me/password-mail', { method: 'POST', body: { locale: locale.value } })
  mailSent.value = t('settings.passwordMailSent', { email: me.value?.email ?? '' })
})

function openPassword() {
  currentPassword.value = ''
  newPassword.value = ''
  mailSent.value = ''
  for (const form of [password, passwordMail]) {
    form.message.value = ''
    form.errors.value = {}
  }
}

const googleBack = route.query.google
const googleMessage = ref(typeof googleBack === 'string' && googleBack !== 'linked' && te(`errors.${googleBack}`) ? t(`errors.${googleBack}`) : '')
const unlinking = ref(false)
// Back from Google: what went wrong is told where another try starts.
onMounted(() => {
  if (googleBack === 'linked') toast.show({ type: 'success', title: t('settings.googleLinked') })
  else if (googleMessage.value) googleDialog.value?.show()
})

async function unlinkGoogle() {
  if (unlinking.value) return
  unlinking.value = true
  googleMessage.value = ''
  try {
    await $fetch('/api/me/google', { method: 'DELETE' })
    await refreshMe()
    googleDialog.value?.close()
    toast.show({ type: 'success', title: t('settings.googleUnlinked') })
  }
  catch (error) {
    googleMessage.value = parse(error).message
  }
  finally {
    unlinking.value = false
  }
}

const currency = ref(viewerCurrency(me.value?.currency))
const currencies = computed(() => PRICE_CURRENCIES.map((code) => {
  const sign = currencySign(code, locale.value)
  return { code, name: sign === code ? code : `${code} (${sign})` }
}))
const currencyBusy = ref(false)
const currencySaved = ref('')
const currencyMessage = ref('')

async function onCurrency(event: Event) {
  const select = event.target as HTMLSelectElement
  const chosen = select.value
  if (currencyBusy.value) {
    select.value = currency.value
    return
  }
  currencyBusy.value = true
  currencySaved.value = ''
  currencyMessage.value = ''
  try {
    await $fetch('/api/me', { method: 'PATCH', body: { currency: chosen } })
    currency.value = chosen
    await refreshSession()
    currencySaved.value = t('settings.currencySaved', { currency: chosen })
  }
  catch (error) {
    select.value = currency.value
    currencyMessage.value = parse(error).message
  }
  finally {
    currencyBusy.value = false
  }
}

const anonymousDefault = ref(me.value?.anonymousDefault ?? false)
const givingBusy = ref(false)
const givingSaved = ref('')
const givingMessage = ref('')

async function onAnonymousDefault(event: Event) {
  const input = event.target as HTMLInputElement
  const anonymous = input.checked
  if (givingBusy.value) {
    input.checked = !anonymous
    return
  }
  givingBusy.value = true
  givingSaved.value = ''
  givingMessage.value = ''
  try {
    await $fetch('/api/me', { method: 'PATCH', body: { anonymousDefault: anonymous } })
    anonymousDefault.value = anonymous
    await refreshSession()
    givingSaved.value = t(anonymous ? 'settings.anonymousOn' : 'settings.anonymousOff')
  }
  catch (error) {
    input.checked = !anonymous
    givingMessage.value = parse(error).message
  }
  finally {
    givingBusy.value = false
  }
}

const deleteDialog = useTemplateRef<HTMLDialogElement>('deleteDialog')
const deletePassword = ref('')

const removal = useForm(async () => {
  await $fetch('/api/me', { method: 'DELETE', body: hasPassword.value ? { currentPassword: deletePassword.value } : {} })
  // A full page load, as after logging out: nothing of the account stays in memory.
  window.location.assign(localePath('/'))
})

function openDelete() {
  deletePassword.value = ''
  removal.message.value = ''
  removal.errors.value = {}
  deleteDialog.value?.showModal()
  // Cancel has the focus, and on a small screen the browser scrolls it into view: past what
  // goes and what stays. The dialog opens where that starts.
  deleteDialog.value?.scrollTo(0, 0)
}
</script>

<template>
  <div>
    <PageHead :title="t('settings.title')" />

    <section class="band section" data-paint="1" aria-labelledby="profile-title">
      <div class="inner">
        <div class="section-head">
          <h2 id="profile-title" class="section-title">{{ t('settings.profileTitle') }}</h2>
        </div>
        <div class="section-body settings-body">
          <ProfilePicture v-if="me" :person="me" @changed="refreshMe()" />
          <ul class="rows">
            <SettingDialog ref="nameDialog" :title="t('settings.changeName')" :label="t('settings.displayName')" :value="me?.displayName" @opening="openName">
              <form :ref="profile.form" class="form" method="post" novalidate :aria-label="t('settings.displayName')" @submit.prevent="profile.run">
                <p v-if="profile.message.value" class="form-message" role="alert">{{ profile.message.value }}</p>
                <FormField id="name" v-slot="field" :label="t('settings.displayName')" :error="profile.errors.value.displayName">
                  <input
                    id="name"
                    v-model="displayName"
                    name="name"
                    type="text"
                    autocomplete="name"
                    maxlength="60"
                    required
                    :aria-describedby="field.describedBy"
                    :aria-invalid="field.invalid"
                  >
                </FormField>
                <div class="actions">
                  <artui-button>
                    <button type="submit">{{ t('settings.save') }}</button>
                  </artui-button>
                </div>
              </form>
            </SettingDialog>
            <SettingDialog :title="t('settings.changeEmail')" :label="t('settings.email')" :value="me?.email" @opening="openEmail">
              <form :ref="emailChange.form" class="form" method="post" novalidate :aria-label="t('settings.email')" @submit.prevent="emailChange.run">
                <p v-if="emailChange.message.value" class="form-message" role="alert">{{ emailTaken ? t('settings.emailTaken') : emailChange.message.value }}</p>
                <input v-if="hasPassword" type="email" name="email" autocomplete="username" :value="me?.email" hidden readonly>
                <FormField id="new-email" v-slot="field" :label="t('settings.newEmail')" :hint="t('settings.newEmailHint')" :error="emailChange.errors.value.email">
                  <input
                    id="new-email"
                    v-model="newEmail"
                    name="new-email"
                    type="email"
                    autocomplete="email"
                    autocapitalize="none"
                    spellcheck="false"
                    maxlength="254"
                    required
                    :aria-describedby="field.describedBy"
                    :aria-invalid="field.invalid"
                  >
                </FormField>
                <PasswordField v-if="hasPassword" id="email-current-password" v-model="emailPassword" :label="t('settings.currentPassword')" autocomplete="current-password" :error="emailChange.errors.value.currentPassword" />
                <div class="actions">
                  <artui-button>
                    <button type="submit" :aria-disabled="emailChange.pending.value || undefined">{{ t('settings.changeEmail') }}</button>
                  </artui-button>
                </div>
                <p class="form-message" role="status">{{ emailSent }}</p>
              </form>
            </SettingDialog>
            <SettingDialog ref="passwordDialog" :title="t(hasPassword ? 'settings.changePassword' : 'settings.passwordTitle')" :label="t('settings.passwordTitle')" :value="t(hasPassword ? 'settings.passwordYes' : 'settings.passwordNo')" @opening="openPassword">
              <p v-if="!hasPassword">{{ t('settings.passwordSetIntro') }}</p>
              <form v-if="hasPassword" :ref="password.form" class="form" method="post" novalidate :aria-label="t('settings.passwordTitle')" @submit.prevent="password.run">
                <p v-if="password.message.value" class="form-message" role="alert">{{ password.message.value }}</p>
                <input type="email" name="email" autocomplete="username" :value="me?.email" hidden readonly>
                <PasswordField id="current-password" v-model="currentPassword" :label="t('settings.currentPassword')" autocomplete="current-password" :error="password.errors.value.currentPassword" />
                <PasswordField id="new-password" v-model="newPassword" :label="t('settings.newPassword')" :hint="t('auth.passwordHint')" autocomplete="new-password" :minlength="8" :error="password.errors.value.newPassword" />
                <div class="actions">
                  <artui-button>
                    <button type="submit" :aria-disabled="password.pending.value || undefined">{{ t('settings.changePassword') }}</button>
                  </artui-button>
                  <NuxtLink class="actions-link" :to="localePath('/forgot')">{{ t('auth.forgotLink') }}</NuxtLink>
                </div>
              </form>
              <form v-else :ref="passwordMail.form" class="form" method="post" novalidate :aria-label="t('settings.passwordTitle')" @submit.prevent="passwordMail.run">
                <p v-if="passwordMail.message.value" class="form-message" role="alert">{{ passwordMail.message.value }}</p>
                <div class="actions">
                  <artui-button>
                    <button type="submit" :aria-disabled="passwordMail.pending.value || undefined">{{ t('settings.passwordMail') }}</button>
                  </artui-button>
                </div>
                <p class="form-message" role="status">{{ mailSent }}</p>
              </form>
            </SettingDialog>
            <SettingDialog v-if="options?.google || me?.google" ref="googleDialog" :title="t('settings.googleTitle')" :label="t('settings.googleTitle')" :value="t(me?.google ? 'settings.googleYes' : 'settings.googleNo')" @opening="googleMessage = ''">
              <div class="google-settings">
                <p v-if="googleMessage" class="form-message" role="alert">{{ googleMessage }}</p>
                <template v-if="me?.google">
                  <p>{{ t('settings.googleOn') }}</p>
                  <artui-button v-if="me.hasPassword">
                    <button data-variant="secondary" type="button" :aria-disabled="unlinking || undefined" @click="unlinkGoogle">{{ t('settings.googleUnlink') }}</button>
                  </artui-button>
                </template>
                <GoogleLogin v-else :from="route.path" link :label="t('settings.googleLink')" />
              </div>
            </SettingDialog>
          </ul>
        </div>
      </div>
    </section>

    <NoticeSettings v-if="me" :mails="options?.mails ?? false" :me="me" @changed="refreshMe()" />

    <section class="band section" data-paint="3" aria-labelledby="preferences-title">
      <div class="inner">
        <div class="section-head">
          <h2 id="preferences-title" class="section-title">{{ t('settings.preferencesTitle') }}</h2>
        </div>
        <div class="section-body settings-body">
          <ul class="rows">
            <SettingSwitch :label="t('settings.anonymousDefault')" :hint="t('settings.anonymousDefaultHint')" :checked="anonymousDefault" :busy="givingBusy" @change="onAnonymousDefault" />
            <li class="setting setting-pair">
              <div class="setting-text">
                <span id="currency-title" class="setting-name">{{ t('settings.currencyTitle') }}</span>
                <span id="currency-intro" class="setting-hint">{{ t('settings.currencyIntro') }}</span>
              </div>
              <select
              class="settings-currency"
              :value="currency"
              aria-labelledby="currency-title"
              aria-describedby="currency-intro"
              :aria-busy="currencyBusy || undefined"
              @change="onCurrency"
            >
              <option v-for="choice in currencies" :key="choice.code" :value="choice.code">{{ choice.name }}</option>
            </select>
            </li>
            <li class="setting setting-pair">
              <div class="setting-text">
                <span id="appearance-title" class="setting-name">{{ t('settings.appearanceTitle') }}</span>
                <span id="appearance-intro" class="setting-hint">{{ t('settings.appearanceIntro') }}</span>
              </div>
              <SchemeChoice labelledby="appearance-title" describedby="appearance-intro" />
            </li>
          </ul>
          <p v-if="givingMessage || currencyMessage" class="form-message" role="alert">{{ givingMessage || currencyMessage }}</p>
          <p class="visually-hidden" role="status">{{ givingSaved }}</p>
          <p class="visually-hidden" role="status">{{ currencySaved }}</p>
        </div>
      </div>
    </section>

    <section class="band section" data-paint="4" aria-labelledby="account-title">
      <div class="inner">
        <div class="section-head">
          <h2 id="account-title" class="section-title">{{ t('settings.accountTitle') }}</h2>
        </div>
        <div class="section-body settings-body">
          <ul class="rows">
            <li class="setting setting-pair">
              <div class="setting-text">
                <span class="setting-name">{{ t('settings.exportTitle') }}</span>
                <span id="export-intro" class="setting-hint">{{ t('settings.exportIntro') }}</span>
              </div>
              <a class="button" data-variant="secondary" data-size="s" href="/api/me/export" download="pakske.json" aria-describedby="export-intro">{{ t('settings.exportOpen') }}</a>
            </li>
            <li class="setting setting-pair">
              <div class="setting-text">
                <span class="setting-name">{{ t('settings.deleteTitle') }}</span>
                <span id="delete-intro" class="setting-hint">{{ t('settings.deleteIntro') }}</span>
              </div>
              <artui-button class="danger">
                <button data-variant="secondary" data-size="s" type="button" aria-describedby="delete-intro" @click="openDelete">{{ t('settings.deleteOpen') }}</button>
              </artui-button>
            </li>
          </ul>
        </div>
      </div>
    </section>

    <!-- Cancel has the focus, so Enter or a stray tap deletes nothing; the password field's own
         Enter does submit, as in any form. -->
    <dialog ref="deleteDialog" class="dialog" aria-labelledby="delete-dialog-title">
      <h2 id="delete-dialog-title">{{ t('settings.deleteDialogTitle') }}</h2>
      <p>{{ t('settings.deleteGone') }}</p>
      <ul class="settings-gone">
        <li>{{ t('settings.deleteLogin') }}</li>
        <li>{{ t('settings.deleteLists', { days: KEPT_FOR_BUYERS_DAYS }) }}</li>
        <li>{{ t('settings.deleteGiving') }}</li>
        <li>{{ t('settings.deleteFriends') }}</li>
        <li>{{ t('settings.deleteSanta') }}</li>
      </ul>
      <p>{{ t('settings.deleteStays') }}</p>
      <ul class="settings-gone">
        <li>{{ t('settings.deleteShared') }}</li>
        <li>{{ t('settings.deleteNotes') }}</li>
      </ul>
      <p>{{ t('settings.deleteAgain') }}</p>
      <form :ref="removal.form" class="form" method="post" novalidate aria-labelledby="delete-dialog-title" @submit.prevent="removal.run">
        <p v-if="removal.message.value" class="form-message" role="alert">{{ removal.message.value }}</p>
        <template v-if="hasPassword">
          <input type="email" name="email" autocomplete="username" :value="me?.email" hidden readonly>
          <PasswordField id="delete-current-password" v-model="deletePassword" :label="t('settings.currentPassword')" autocomplete="current-password" :error="removal.errors.value.currentPassword" />
        </template>
        <div class="actions">
          <artui-button>
            <button data-variant="secondary" type="button" autofocus @click="deleteDialog?.close()">{{ t('settings.deleteCancel') }}</button>
          </artui-button>
          <artui-button class="danger">
            <button type="submit" :aria-disabled="removal.pending.value || undefined">{{ t('settings.deleteConfirm') }}</button>
          </artui-button>
        </div>
      </form>
      <DialogClose />
    </dialog>
  </div>
</template>

<script setup lang="ts">
const { t, locale } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const { user } = useUserSession()

useHead({ title: () => t('auth.registerTitle') })

// Where to go once the account exists: only a path on this site, never another site.
const origin = useRequestURL().origin
const next = computed(() => safeNextPath(route.query.next, origin))

if (user.value) await navigateTo(next.value ?? localePath('/'))

const { te } = useI18n()
const googleMessage = computed(() => {
  const code = route.query.google
  return typeof code === 'string' && te(`errors.${code}`) ? t(`errors.${code}`) : ''
})

const displayName = useFieldValue('name')
const email = useFieldValue('email')
const password = useFieldValue('new-password')
const { data: options } = await useFetch('/api/auth/options', { key: 'auth-options' })
const holidayMail = ref(false)

const { form, pending, message, errors, run } = useForm(async () => {
  await $fetch('/api/auth/register', {
    method: 'POST',
    body: { displayName: displayName.value, email: email.value, password: password.value, locale: locale.value, holidayMail: holidayMail.value },
  })
  // A full page load: everything on screen is then rendered for the person who just registered.
  window.location.assign(next.value ?? localePath('/'))
})
</script>

<template>
  <div>
    <PageHead :title="t('auth.registerTitle')" :lead="t('auth.registerLead')" />
    <section class="band wide" data-paint="1">
      <div class="inner">
        <form ref="form" class="form" method="post" novalidate @submit.prevent="run">
          <p v-if="googleMessage" class="form-message" role="alert">{{ googleMessage }}</p>
          <p v-if="message" class="form-message" role="alert">{{ message }}</p>
          <FormField id="name" v-slot="field" :label="t('auth.displayName')" :error="errors.displayName">
            <input
              id="name"
              v-model="displayName"
              name="name"
              type="text"
              autocomplete="name"
              maxlength="60"
              required
              enterkeyhint="next"
              :aria-describedby="field.describedBy"
              :aria-invalid="field.invalid"
            >
          </FormField>
          <FormField id="email" v-slot="field" :label="t('auth.email')" :error="errors.email">
            <input
              id="email"
              v-model="email"
              name="email"
              type="email"
              autocomplete="username"
              spellcheck="false"
              required
              enterkeyhint="next"
              :aria-describedby="field.describedBy"
              :aria-invalid="field.invalid"
            >
          </FormField>
          <PasswordField id="new-password" v-model="password" :label="t('auth.password')" :hint="t('auth.passwordHint')" autocomplete="new-password" :minlength="8" :error="errors.password" />
          <label v-if="options?.mails" class="check-field">
            <input v-model="holidayMail" type="checkbox" name="holiday-mail">
            <span>{{ t('auth.holidayMail') }}</span>
          </label>
          <i18n-t keypath="auth.agree" tag="p" class="form-note" scope="global">
            <template #terms>
              <NuxtLink :to="localePath('/terms')">{{ t('auth.agreeTerms') }}</NuxtLink>
            </template>
            <template #privacy>
              <NuxtLink :to="localePath('/privacy')">{{ t('auth.agreePrivacy') }}</NuxtLink>
            </template>
          </i18n-t>
          <div class="actions wide">
            <artui-button>
              <button type="submit" :aria-disabled="pending || undefined">{{ pending ? t('auth.busy') : t('auth.register') }}</button>
            </artui-button>
          </div>
          <GoogleLogin :from="route.path" :next="next" :label="t('auth.google')" :or="t('auth.or')" />
          <p>
            {{ t('auth.haveAccount') }}
            <NuxtLink :to="{ path: localePath('/login'), query: next ? { next } : {} }">{{ t('auth.login') }}</NuxtLink>
          </p>
        </form>
      </div>
    </section>
  </div>
</template>

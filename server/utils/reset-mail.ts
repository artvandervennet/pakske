import type { H3Event } from 'h3'

export function loginPageUrl(event: H3Event, locale: 'nl' | 'en'): string {
  return `${siteOrigin(event)}${locale === 'en' ? '/en' : ''}/login`
}

export async function sendResetMail(event: H3Event, email: string, locale: 'nl' | 'en') {
  await useIdentity().sendPasswordReset(email, { locale, continueUrl: loginPageUrl(event, locale) })
}

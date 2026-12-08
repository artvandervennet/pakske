export function useSiteHead(options: { error?: boolean } = {}) {
  const { t, locale, locales } = useI18n()
  const route = useRoute()
  const origin = useSiteOrigin()
  const lang = computed(() => locales.value.find(known => known.code === locale.value)?.language ?? locale.value)
  const indexed = computed(() => (options.error ? null : indexedPage(route.path)))

  useHead(() => {
    const page = indexed.value
    const prefix = SITE_LANGUAGES.find(language => language.code === locale.value)?.prefix ?? ''
    const others = page ? alternates(origin, page) : []
    return {
      htmlAttrs: { lang: lang.value },
      titleTemplate: title => (title ? `${title} - ${t('site.name')}` : t('site.name')),
      meta: [{ name: 'robots', content: page ? 'index, follow, max-image-preview:large' : 'noindex, nofollow' }],
      link: page
        ? [
            { rel: 'canonical', href: origin + pathIn(prefix, page) },
            ...others.map(other => ({ rel: 'alternate' as const, hreflang: other.language, href: other.href })),
            { rel: 'alternate' as const, hreflang: 'x-default', href: others[0]!.href },
          ]
        : [],
      noscript: [{ key: 'no-js', class: 'no-js', 'data-paint': 'deep', textContent: t('site.noScript'), tagPosition: 'bodyOpen' as const }],
    }
  })

  // The apps want whole addresses, not paths.
  useSeoMeta({
    description: () => t('home.lead'),
    ogType: 'website',
    ogSiteName: () => t('site.name'),
    ogLocale: () => lang.value.replace('-', '_'),
    ogUrl: () => origin + route.path,
    ogTitle: () => t('preview.title'),
    ogDescription: () => t('home.lead'),
    ogImage: () => [{ url: `${origin}/preview.png`, type: 'image/png' as const, width: 1200, height: 630, alt: t('preview.image') }],
    twitterCard: 'summary_large_image',
  })
}

export function useSiteOrigin(): string {
  const forwarded = import.meta.server && useRuntimeConfig().trustProxy === true
  return useRequestURL({ xForwardedHost: forwarded }).origin
}

import { fileURLToPath } from 'node:url'

const isProd = process.env.NODE_ENV === 'production'

// Runs before the stylesheets apply, so the page never flashes the wrong scheme. useScheme() writes the same key.
const schemeScript = `try{const s=localStorage.getItem('gesso-scheme')||'auto';document.documentElement.dataset.scheme=s;document.querySelector('meta[name="color-scheme"]').content=s==='auto'?'light dark':s}catch{}`

export default defineNuxtConfig({
  compatibilityDate: '2026-11-01',
  devtools: { enabled: false },
  // Not 3000: on this machine another project's Docker container already publishes that port.
  devServer: { port: 3400 },
  modules: ['nuxt-auth-utils', '@nuxtjs/i18n'],
  css: ['~/assets/css/main.css'],

  // Lets `tailscale serve` put the dev server on a phone; nothing outside the tailnet gets there.
  vite: { server: { allowedHosts: ['.ts.net'] } },

  vue: {
    compilerOptions: {
      isCustomElement: tag => tag.startsWith('artui-'),
    },
  },

  app: {
    head: {
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        // Nuxt sorts a script ahead of an ordinary meta tag, and schemeScript has to find this one.
        { name: 'color-scheme', content: 'light dark', tagPriority: -14 },
      ],
      link: [
        { rel: 'icon', href: '/favicon.ico', sizes: '32x32 48x48' },
        { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      ],
      script: [{ innerHTML: schemeScript, tagPosition: 'head' }],
    },
  },

  runtimeConfig: {
    dataDir: '.data',
    maxUsers: 200,
    trustProxy: false,
    noindex: false,
    firebase: {
      apiKey: '',
      authEmulatorHost: '',
    },
    mail: {
      resendKey: '',
      from: '',
      siteUrl: '',
    },
    bol: {
      clientId: '',
      clientSecret: '',
    },
    public: {
      operator: {
        name: '',
        email: '',
        network: '',
        backups: '',
      },
    },
    session: {
      maxAge: 60 * 60 * 24 * 60,
      cookie: { secure: isProd },
    },
  },

  i18n: {
    defaultLocale: 'nl',
    strategy: 'prefix_except_default',
    detectBrowserLanguage: false,
    // SITE_LANGUAGES in shared/utils/seo.ts says the same, for robots.txt and the sitemap.
    locales: [
      { code: 'nl', language: 'nl-BE', name: 'Nederlands', file: 'nl.json' },
      { code: 'en', language: 'en-GB', name: 'English', file: 'en.json' },
    ],
  },

  nitro: {
    // The server runs from a folder without the repository, so the build takes CHANGELOG.md along.
    serverAssets: [{ baseName: 'changelog', dir: fileURLToPath(new URL('.', import.meta.url)), pattern: 'CHANGELOG.md' }],
  },

  typescript: { strict: true },
})

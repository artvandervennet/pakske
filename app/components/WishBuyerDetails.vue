<script setup lang="ts">
import type { WishView } from '#shared/schemas/list'
import type { WishTickState } from '~/composables/useWishTick'

const props = defineProps<{ wish: WishView, token: string, owners: string[], tick: WishTickState, bare?: boolean }>()
const emit = defineEmits<{ changed: [] }>()

const { t, locale } = useI18n()
const names = useNames()
const route = useRoute()
const localePath = useLocalePath()

const linkHosts = computed(() => linkNames(props.wish.urls))
const shownPriceOf = useShownPrice()
const price = computed(() => (props.wish.price ? shownPriceOf(props.wish.price) : null))

// The switch shows the choice at once. It goes out with the tick's own request (resend), one
// at a time with the number, so a switch and a press made together can't reach the server the
// wrong way round, and a choice made while a tick is on its way goes along with the next one.
const { isAnonymous, choose } = useBuyAnonymously()
const anonymousId = useId()

async function onAnonymous(event: Event) {
  const input = event.target as HTMLInputElement
  if (props.wish.role !== 'buyer') return
  choose(props.wish.id, input.checked)
  if (await props.tick.resend()) return
  choose(props.wish.id, undefined)
  input.checked = isAnonymous(props.wish)
}
const hiddenFrom = computed(() => [...props.owners, ...props.wish.sharedWith])
const id = useId()
const loginLink = computed(() => ({
  path: localePath('/login'),
  query: { next: `${route.path}#wish-${props.wish.id}` },
}))

const viewPicture = usePictureViewer()
function enlarge(event: MouseEvent) {
  if (!props.wish.image) return
  viewPicture?.({ src: props.wish.image, title: props.wish.title }, (event.currentTarget as HTMLElement).querySelector('img'))
}
</script>

<template>
  <div class="wish-card-body buyer" :class="{ pictured: wish.image, noted: wish.role === 'buyer' && !bare }">
    <button v-if="wish.image && viewPicture" type="button" class="wish-picture-zoom" :aria-label="t('wish.pictureEnlarge')" @click="enlarge">
      <img class="wish-picture" :src="wish.image" alt="" decoding="async">
      <AppIcon name="expand" />
    </button>
    <img v-else-if="wish.image" class="wish-picture" :src="wish.image" alt="" decoding="async">
    <div class="wish-card-column">
      <p v-if="wish.role === 'buyer' && wish.removed && !bare" class="form-message">
        {{ owners.length ? t('wish.removedIntro', { names: names(owners), days: KEPT_FOR_BUYERS_DAYS }, owners.length) : t('wish.removedIntroNobody', { days: KEPT_FOR_BUYERS_DAYS }) }}
      </p>
      <p v-if="wish.description" class="wish-text">{{ wish.description }}</p>
      <p v-if="wish.price" class="wish-price"><span class="visually-hidden">{{ t('wish.price') }}</span> {{ price?.text }}<template v-if="price?.original">{{ ' ' }}<span class="wish-price-original">{{ t('wish.priceOriginal', { price: price.original }) }}</span></template></p>
      <ul v-if="wish.urls.length" class="wish-links">
        <li v-for="(url, index) in wish.urls" :key="url">
          <art-button variant="secondary" size="s">
            <a :href="url" target="_blank" rel="noopener noreferrer"><AppIcon name="link" />{{ t('wish.viewOn', { host: linkHosts[index] }) }}<span class="visually-hidden"> {{ t('wish.newTab') }}</span></a>
          </art-button>
        </li>
      </ul>

      <template v-if="wish.role === 'buyer'">
        <div class="wish-give-block">
          <WishGive :wish="wish" :tick="tick" />
          <div v-if="!wish.removed" class="switch-field">
            <label class="switch">
              <input
                type="checkbox"
                role="switch"
                :checked="isAnonymous(wish)"
                :aria-describedby="`${anonymousId}-hint`"
                @change="onAnonymous"
              >
              {{ t('purchase.anonymous') }}
            </label>
            <p :id="`${anonymousId}-hint`" class="switch-hint">{{ t('purchase.anonymousHint') }}</p>
          </div>
        </div>

        <div v-if="!bare" class="wish-field">
          <h4 :id="`${id}-who`" class="wish-label">{{ t('purchase.title') }}</h4>
          <ul v-if="wish.purchases.length" class="people" :aria-labelledby="`${id}-who`">
            <li v-for="(purchase, index) in wish.purchases" :key="index" :class="{ mine: purchase.mine }">
              <span>{{ purchase.mine ? (purchase.anonymous ? t('purchase.youAnonymous') : t('purchase.you')) : purchase.name ?? t('purchase.someone') }}</span>
              <span v-if="wish.quantity !== 1" class="count">{{ purchase.quantity }}×</span>
            </li>
          </ul>
          <p v-else class="muted">{{ t('purchase.nobody') }}</p>
        </div>
      </template>

      <p v-else-if="wish.role === 'anon'" class="muted">
        {{ t('wish.anonHint') }}
        <NuxtLink :to="loginLink">{{ t('nav.login') }}</NuxtLink>
      </p>
    </div>
    <div v-if="wish.role === 'buyer' && !bare" class="wish-card-column">
      <WishNotes :wish="wish" :token="token" :hidden-from="hiddenFrom" @changed="emit('changed')" />
    </div>
  </div>
</template>

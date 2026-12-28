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
const whoSees = computed(() => [...new Set(hiddenFrom.value)])
const anonymousHint = computed(() => (whoSees.value.length
  ? t('purchase.anonymousHint', { names: names(whoSees.value) }, whoSees.value.length)
  : t('purchase.anonymousHintNobody')))
// The viewer's own part is in the control above: the list is only there for the others.
const others = computed(() => (props.wish.role === 'buyer' && !props.bare ? props.wish.purchases.filter(purchase => !purchase.mine) : []))
const informed = computed(() => !!(props.wish.description || props.wish.price || props.wish.urls.length
  || (props.wish.role === 'buyer' && props.wish.removed && !props.bare) || props.wish.role === 'anon'))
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
  <div class="wish-card-body buyer" :class="{ pictured: wish.image, informed, noted: wish.role === 'buyer' && !bare }">
    <button v-if="wish.image && viewPicture" type="button" class="wish-picture-zoom" :aria-label="t('wish.pictureEnlarge')" @click="enlarge">
      <img class="wish-picture" :src="wish.image" alt="" decoding="async">
      <AppIcon name="expand" />
    </button>
    <img v-else-if="wish.image" class="wish-picture" :src="wish.image" alt="" decoding="async">
    <div v-if="informed" class="wish-card-column wish-about">
      <p v-if="wish.role === 'buyer' && wish.removed && !bare" class="form-message">
        {{ owners.length ? t('wish.removedIntro', { names: names(owners), days: KEPT_FOR_BUYERS_DAYS }, owners.length) : t('wish.removedIntroNobody', { days: KEPT_FOR_BUYERS_DAYS }) }}
      </p>
      <p v-if="wish.description" class="wish-text">{{ wish.description }}</p>
      <p v-if="wish.price" class="wish-price"><span class="visually-hidden">{{ t('wish.price') }}</span> {{ price?.text }}<template v-if="price?.original">{{ ' ' }}<span class="wish-price-original">{{ t('wish.priceOriginal', { price: price.original }) }}</span></template></p>
      <ul v-if="wish.urls.length" class="wish-links">
        <li v-for="(url, index) in wish.urls" :key="url">
          <!-- A name and no hidden words: Gesso cuts this button's letters out of its ground, and
               Chrome then paints the hidden ones too. -->
          <a class="button" data-variant="secondary" data-size="s" :href="url" target="_blank" rel="noopener noreferrer" :aria-label="`${t('wish.viewOn', { host: linkHosts[index] })} ${t('wish.newTab')}`"><AppIcon name="link" />{{ t('wish.viewOn', { host: linkHosts[index] }) }}</a>
        </li>
      </ul>
      <p v-if="wish.role === 'anon'" class="muted">
        {{ t('wish.anonHint') }}
        <NuxtLink :to="loginLink">{{ t('nav.login') }}</NuxtLink>
      </p>
    </div>

    <div v-if="wish.role === 'buyer'" class="give-panel">
      <div v-if="others.length" class="give-others">
        <h4 :id="`${id}-who`" class="wish-label">{{ wish.mine > 0 ? t('purchase.titleOthers') : t('purchase.title') }}</h4>
        <ul class="people" :aria-labelledby="`${id}-who`">
          <li v-for="(purchase, index) in others" :key="index">
            <span>{{ purchase.name ?? t('purchase.someone') }}</span>
            <span v-if="wish.quantity !== 1" class="count">{{ purchase.quantity }}×</span>
          </li>
        </ul>
      </div>
      <!-- Before the button, and it stays when you press: the button would jump up under the thumb. -->
      <p v-else-if="!bare && !wish.removed && (wish.mine > 0 || !tick.unavailable)" class="give-others muted">{{ t(wish.mine > 0 ? 'purchase.nobodyElse' : 'purchase.nobody') }}</p>
      <WishGive :wish="wish" :tick="tick" />
      <GiveDay v-if="wish.mine > 0 && !wish.removed" :wish="wish" :tick="tick" :owners="owners" />
      <div v-if="!wish.removed && (wish.mine > 0 || !tick.unavailable)" class="give-row">
        <label :for="`${id}-anonymous`">{{ t('purchase.anonymous') }}</label>
        <span class="switch">
          <input
            :id="`${id}-anonymous`"
            type="checkbox"
            role="switch"
            :checked="isAnonymous(wish)"
            :aria-describedby="`${id}-anonymous-hint`"
            @change="onAnonymous"
          >
        </span>
        <span :id="`${id}-anonymous-hint`" class="give-row-hint">{{ anonymousHint }}</span>
      </div>
    </div>
    <WishNotes v-if="wish.role === 'buyer' && !bare" :wish="wish" :token="token" :hidden-from="hiddenFrom" @changed="emit('changed')" />
  </div>
</template>

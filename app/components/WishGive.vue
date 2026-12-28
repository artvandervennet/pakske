<script setup lang="ts">
import type { BuyerWish, OwnerWish } from '#shared/schemas/list'
import type { WishTickState } from '~/composables/useWishTick'

const props = defineProps<{ wish: BuyerWish | OwnerWish, tick: WishTickState }>()

const { t } = useI18n()
const own = computed(() => props.wish.role === 'owner')
const full = computed(() => props.tick.unavailable && props.wish.role === 'buyer' && !props.wish.removed)
const press = computed(() => ({
  'type': 'button' as const,
  'aria-pressed': props.tick.mine > 0 ? 'true' as const : 'false' as const,
  'aria-disabled': props.tick.unavailable || props.tick.blocked || undefined,
  'aria-describedby': props.tick.describedBy,
}))
</script>

<template>
  <div class="wish-give" :class="{ own }">
    <!-- aria-disabled instead of disabled: a button that turns disabled under the keyboard
         loses the focus, and the person pressing it would have to find their place again. -->
    <template v-if="tick.once">
      <!-- `controlled`: the wish is also ticked in its row, or by a list that arrives, and artui
           would go on from the last press on this button. -->
      <artui-button v-if="!own" controlled :pressed="tick.mine > 0">
        <button v-bind="press" @click="tick.flip()">
          <span v-if="tick.mine > 0" class="give-box" aria-hidden="true"><AppIcon name="check" /></span>
          <AppIcon v-else name="gift" />
          {{ t('tick.give') }}
          <span v-if="tick.mine > 0" class="give-back" aria-hidden="true">{{ t('tick.giveNot') }}</span>
        </button>
      </artui-button>
      <button v-else v-bind="press" class="give-own" @click="tick.flip()">
        <span class="give-box" aria-hidden="true"><AppIcon v-if="tick.mine > 0" name="check" /></span>
        {{ t('tick.own') }}
      </button>
    </template>
    <div v-else class="give-count" role="group" :aria-label="t(own ? 'tick.ownGroup' : 'tick.giveGroup', { title: wish.title })">
      <span class="give-count-words">{{ t(own ? 'tick.ownSome' : 'tick.giveSome') }}</span>
      <div class="stepper">
        <button
          type="button"
          :aria-label="t(own ? 'tick.ownLess' : 'tick.less', { title: wish.title })"
          :aria-disabled="!tick.canLower || tick.blocked || undefined"
          :aria-describedby="tick.describedBy"
          @click="tick.less()"
        >
          <AppIcon name="minus" />
        </button>
        <span class="stepper-count" aria-hidden="true">{{ tick.mine }}</span>
        <button
          type="button"
          :aria-label="t(own ? 'tick.ownMore' : 'tick.more', { title: wish.title })"
          :aria-disabled="!tick.raisable || tick.blocked || undefined"
          :aria-describedby="tick.describedBy"
          @click="tick.more()"
        >
          <AppIcon name="plus" />
        </button>
      </div>
      <span v-if="tick.ceiling !== null" class="give-count-words" aria-hidden="true">{{ t('tick.of', { quantity: tick.ceiling }) }}</span>
      <span class="visually-hidden" aria-live="polite">{{ tick.countWords }}</span>
    </div>
    <p v-if="full" class="wish-give-hint">{{ t(wish.role === 'buyer' && wish.received > 0 ? 'tick.received' : 'tick.full') }}</p>
    <p v-if="tick.message" :id="tick.messageId" class="wish-tick-message" role="alert">{{ tick.message }}</p>
  </div>
</template>

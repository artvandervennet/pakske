<script setup lang="ts">
import type { OwnGift } from '#shared/schemas/list'

const props = defineProps<{ gift: OwnGift }>()
const emit = defineEmits<{ mark: [inHand: boolean], delete: [] }>()

const { t } = useI18n()
const titleId = computed(() => `own-gift-${props.gift.id}`)

const confirm = useTemplateRef('confirm')
async function remove(from: HTMLElement) {
  if (await confirm.value?.ask(from)) emit('delete')
}
</script>

<template>
  <li class="row given-row" :class="{ bought: gift.inHand }">
    <WishThumb :wish="{ id: gift.id, image: null }" />
    <div class="row-text">
      <span :id="titleId" class="row-title">{{ gift.title }}</span>
      <span class="row-meta">{{ t('home.ownGift') }}</span>
    </div>
    <button
      type="button"
      class="icon-button"
      :aria-label="t('home.ownDelete')"
      :aria-describedby="titleId"
      @click="remove($event.currentTarget as HTMLElement)"
    >
      <AppIcon name="close" />
    </button>
    <BoughtBox :title="gift.title" :checked="gift.inHand" @mark="inHand => $emit('mark', inHand)" />
    <ConfirmDialog
      ref="confirm"
      :title="t('home.ownDeleteTitle', { title: gift.title })"
      :body="t('home.ownDeleteBody')"
      :confirm="t('home.ownDelete')"
    />
  </li>
</template>

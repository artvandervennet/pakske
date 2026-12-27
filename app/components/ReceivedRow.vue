<script setup lang="ts">
import type { ReceivedGift } from '#shared/schemas/list'
import type { ReceivedPatchInput } from '#shared/schemas/input'

const props = defineProps<{ gift: ReceivedGift, names: string[] }>()
const emit = defineEmits<{ save: [change: ReceivedPatchInput], delete: [] }>()

const { t, locale } = useI18n()
const today = useToday()
const id = useId()
const open = ref(false)

// The painted study is picked by a number, and this id is a random text.
const thumb = computed(() => ({ id: Number.parseInt(props.gift.id.slice(0, 8), 16), image: props.gift.image }))
const meta = computed(() => {
  const { from, receivedOn, quantity } = props.gift
  return [
    from ? t('got.fromName', { name: from }) : t('got.fromOpen'),
    receivedOn && shortDay(receivedOn, today.value, locale.value),
    quantity > 1 && `${quantity}×`,
  ].filter(Boolean).join(' · ')
})

const confirm = useTemplateRef<{ ask: (from: HTMLElement | null) => Promise<boolean> }>('confirm')
async function askToDelete(event: Event) {
  if (await confirm.value?.ask(event.currentTarget as HTMLElement)) emit('delete')
}
</script>

<template>
  <li class="row received-row">
    <WishThumb :wish="thumb" />
    <button type="button" class="received-toggle" :aria-expanded="open ? 'true' : 'false'" :aria-controls="`${id}-more`" @click="open = !open">
      <span class="row-title">{{ gift.title }}</span>
      <span class="row-meta">{{ meta }}</span>
    </button>
    <span v-if="gift.useBy" class="tape">{{ gift.used ? t('got.used') : t('got.before', { day: shortDay(gift.useBy, today, locale) }) }}</span>
    <span class="wish-chevron" :class="{ open }"><AppIcon name="chevron" /></span>
    <div :id="`${id}-more`" class="received-more" :hidden="!open">
      <template v-if="open">
        <GotFields :gift="gift" :names="names" @save="change => emit('save', change)" />
        <div class="received-foot">
          <BoughtBox v-if="gift.useBy || gift.used" used :title="gift.title" :checked="gift.used" @mark="used => emit('save', { used })" />
          <artui-button class="danger">
            <button data-variant="quiet" data-size="s" type="button" @click="askToDelete">{{ t('home.ownDelete') }}</button>
          </artui-button>
        </div>
      </template>
    </div>
    <ConfirmDialog ref="confirm" :title="t('home.ownDeleteTitle', { title: gift.title })" :body="t('got.deleteBody')" :confirm="t('home.ownDelete')" />
  </li>
</template>

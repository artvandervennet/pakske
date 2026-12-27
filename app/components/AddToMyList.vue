<script setup lang="ts">
import type { ListTarget } from '#shared/schemas/input'
import type { BuyerWish, MyLists } from '#shared/schemas/list'

const props = defineProps<{ wish: BuyerWish, token: string, canLink: boolean }>()
const emit = defineEmits<{ added: [list: { token: string, title: string }], removed: [] }>()

const { t } = useI18n()
const { parse } = useApiError()
const id = useId()

const mine = ref<MyLists | null>(null)
const target = ref<ListTarget | null>(null)
const shown = ref(true)
const busy = ref(false)
const message = ref('')
const nameError = ref('')
const chooser = useTemplateRef<{ focus: () => void }>('chooser')

onMounted(async () => {
  try {
    mine.value = await $fetch<MyLists>('/api/me/lists')
  }
  catch (error) {
    message.value = parse(error).message
  }
})

watch(target, () => (nameError.value = ''))

async function add(way: 'link' | 'copy') {
  if (busy.value || !mine.value) return
  if (!target.value) {
    nameError.value = t('fields.required')
    chooser.value?.focus()
    return
  }
  busy.value = true
  message.value = ''
  try {
    const landed = await $fetch<{ token: string, title: string }>(
      `/api/lists/${props.token}/wishes/${props.wish.id}/${way}`,
      { method: 'POST', body: way === 'link' ? { ...target.value, hidden: !shown.value } : target.value },
    )
    emit('added', { token: landed.token, title: landed.title })
  }
  catch (error) {
    const parsed = parse(error)
    if (parsed.code === 'wish_removed') return emit('removed')
    if (parsed.fields.newList) {
      nameError.value = parsed.fields.newList
      chooser.value?.focus()
    }
    else message.value = parsed.message
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="add-to-list" role="group" :aria-label="t('add.open')">
    <template v-if="mine">
      <ListChooser ref="chooser" v-model="target" :lists="mine.lists" :last="mine.last" :legend="t('add.which')" :error="nameError" />
      <ul class="add-to-list-ways">
        <li v-if="canLink">
          <artui-button>
            <button data-size="s" type="button" :aria-describedby="`${id}-linked`" :aria-disabled="busy || undefined" @click="add('link')">{{ t('add.linked') }}</button>
          </artui-button>
          <p :id="`${id}-linked`" class="add-to-list-hint">{{ t('add.linkedHint') }}</p>
          <div class="switch-field">
            <label class="switch">
              <input v-model="shown" type="checkbox" role="switch" :aria-describedby="`${id}-shown`">
              {{ t('share.show') }}
            </label>
            <p :id="`${id}-shown`" class="switch-hint">{{ t('share.showHint') }}</p>
          </div>
        </li>
        <li>
          <artui-button>
            <button data-size="s" type="button" :aria-describedby="`${id}-copy`" :aria-disabled="busy || undefined" @click="add('copy')">{{ t('add.copy') }}</button>
          </artui-button>
          <p :id="`${id}-copy`" class="add-to-list-hint">{{ t('add.copyHint') }}</p>
        </li>
      </ul>
    </template>
    <p v-if="message" class="form-message" role="alert">{{ message }}</p>
  </div>
</template>

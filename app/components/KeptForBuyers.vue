<script setup lang="ts">
// It says the same whether or not anyone ticked anything, so the owner learns nothing from it.
const clear = defineModel<boolean>({ required: true })
const props = defineProps<{ several?: boolean }>()

const { t } = useI18n()
const id = useId()

const why = computed(() => {
  if (clear.value) return t(props.several ? 'kept.whyClearedSeveral' : 'kept.whyCleared')
  return t(props.several ? 'kept.whySeveral' : 'kept.why', { days: KEPT_FOR_BUYERS_DAYS })
})
</script>

<template>
  <div class="kept">
    <p :id="`${id}-why`">{{ why }}</p>
    <div class="switch-field">
      <label class="switch">
        <input v-model="clear" type="checkbox" role="switch" :aria-describedby="`${id}-why`">
        {{ t('kept.clear') }}
      </label>
    </div>
  </div>
</template>

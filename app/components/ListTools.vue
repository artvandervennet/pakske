<script setup lang="ts">
// The two ways to add more than one wish: right under the wishes, above what is already in.
defineProps<{ error: string }>()
defineEmits<{ import: [], section: [] }>()

const { t } = useI18n()
const sectionButton = useTemplateRef<HTMLButtonElement>('sectionButton')
defineExpose({ focus: () => sectionButton.value?.focus() })
</script>

<template>
  <div class="wish-import">
    <button type="button" class="list-tool" @click="$emit('import')"><AppIcon name="import" /><span>{{ t('import.open') }}</span></button>
    <button ref="sectionButton" type="button" class="list-tool" @click="$emit('section')"><AppIcon name="plus" /><span>{{ t('list.addSection') }}</span></button>
    <p v-if="error" class="form-message" role="alert">{{ error }}</p>
  </div>
</template>

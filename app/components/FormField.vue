<script setup lang="ts">
const props = defineProps<{ id: string, label: string, hint?: string, error?: string }>()

const describedBy = computed(() => (props.error ? `${props.id}-error` : undefined))
</script>

<template>
  <div class="field">
    <label :id="`${id}-label`" :for="id">{{ label }} <span v-if="hint" class="hint">{{ hint }}</span></label>
    <slot :described-by="describedBy" :invalid="error ? ('true' as const) : undefined" />
    <span v-if="error" :id="`${id}-error`" class="error">{{ error }}</span>
  </div>
</template>

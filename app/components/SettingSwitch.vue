<script setup lang="ts">
defineProps<{ label: string, hint?: string, checked: boolean, busy?: boolean }>()
defineEmits<{ change: [event: Event] }>()

const id = useId()
</script>

<template>
  <li class="setting">
    <label class="switch setting-switch">
      <span class="setting-text">
        <span :id="`${id}-name`" class="setting-name">{{ label }}</span>
        <span v-if="hint" :id="`${id}-hint`" class="setting-hint">{{ hint }}</span>
      </span>
      <input
        type="checkbox"
        role="switch"
        :checked="checked"
        :aria-busy="busy || undefined"
        :aria-labelledby="`${id}-name`"
        :aria-describedby="hint ? `${id}-hint` : undefined"
        @change="$emit('change', $event)"
      >
    </label>
  </li>
</template>

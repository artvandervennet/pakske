<script setup lang="ts">
defineProps<{
  value: string
  label: string
  saveLabel: string
  cancelLabel: string
  save: (text: string, saved: string) => Promise<string | null>
  failure: { text: string, reason: string } | null
}>()
defineEmits<{ done: [how: 'enter' | 'escape' | 'blur'] }>()

const field = useTemplateRef('field')
</script>

<template>
  <div class="note-edit">
    <EditableText
      ref="field"
      kind="text"
      :value="value"
      :label="label"
      :save="save"
      :failure="failure"
      :maxlength="1000"
      instant
      @done="$emit('done', $event)"
    />
    <div class="actions">
      <artui-button>
        <!-- The press must not take the focus: leaving the field saves too, and would close it under the button. -->
        <button data-size="s" type="button" @mousedown.prevent @click="field?.save()">{{ saveLabel }}</button>
      </artui-button>
      <artui-button>
        <button data-variant="quiet" data-size="s" type="button" @mousedown.prevent @click="field?.cancel()">{{ cancelLabel }}</button>
      </artui-button>
    </div>
  </div>
</template>

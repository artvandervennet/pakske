<script setup lang="ts">
import Password from '~/components/ui/vue/password.vue'

defineProps<{
  id: string
  label: string
  autocomplete: 'current-password' | 'new-password'
  hint?: string
  error?: string
  minlength?: number
}>()
const model = defineModel<string>({ required: true })
const { t } = useI18n()
</script>

<template>
  <FormField :id="id" :label="label" :hint="hint" :error="error">
    <template #default="field">
      <Password
        :id="id"
        v-model="model"
        :name="id"
        :autocomplete="autocomplete"
        :aria-labelledby="`${id}-label`"
        :toggle-label="t('auth.showPassword')"
        :shown-message="t('auth.passwordShown')"
        :hidden-message="t('auth.passwordHidden')"
        :minlength="minlength"
        maxlength="128"
        required
        autocapitalize="none"
        spellcheck="false"
        :aria-describedby="field.describedBy"
        :aria-invalid="field.invalid"
      />
    </template>
  </FormField>
</template>

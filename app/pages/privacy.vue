<script setup lang="ts">
const { operator } = useRuntimeConfig().public
const { data: options } = await useFetch('/api/auth/options', { key: 'auth-options' })
</script>

<template>
  <LegalPage name="privacy" :sections="privacyOutline(operator, options?.mails)" :params="{ operator: operator.name, network: operator.network, backups: operator.backups }" />
</template>

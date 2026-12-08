<script setup lang="ts">
const { operator } = useRuntimeConfig().public
</script>

<template>
  <LegalPage name="privacy" :sections="privacyOutline(operator)" :params="{ operator: operator.name, network: operator.network, backups: operator.backups }" />
</template>

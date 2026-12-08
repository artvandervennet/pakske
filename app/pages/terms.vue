<script setup lang="ts">
const { operator } = useRuntimeConfig().public
</script>

<template>
  <LegalPage name="terms" :sections="termsOutline(operator)" :params="{ operator: operator.name, network: operator.network, backups: operator.backups }" />
</template>

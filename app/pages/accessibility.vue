<script setup lang="ts">
const { operator } = useRuntimeConfig().public
</script>

<template>
  <LegalPage name="accessibility" :sections="accessibilityOutline(operator)" :params="{ operator: operator.name }" />
</template>

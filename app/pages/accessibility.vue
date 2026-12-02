<script setup lang="ts">
// How accessible the site is, after the model statement Belgian public bodies use. Open to everyone.
const { operator } = useRuntimeConfig().public
</script>

<template>
  <LegalPage name="accessibility" :sections="accessibilityOutline(operator)" :params="{ operator: operator.name }" />
</template>

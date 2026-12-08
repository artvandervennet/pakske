<script setup lang="ts">
defineProps<{ title: string, lead?: string | null }>()
</script>

<template>
  <div class="band page-head" data-paint="deep">
    <div class="inner">
      <slot name="title">
        <h1>{{ title }}</h1>
      </slot>
      <slot name="lead">
        <p v-if="lead" class="lead">{{ lead }}</p>
      </slot>
      <div v-if="$slots.actions" class="actions">
        <slot name="actions" />
      </div>
    </div>
    <art-drip class="band-drip" pigment="--surface" stagger flush />
  </div>
</template>

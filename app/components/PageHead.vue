<script setup lang="ts">
defineProps<{ title: string, lead?: string | null }>()
</script>

<template>
  <div class="band page-head" data-paint="deep">
    <div class="inner">
      <div class="page-head-top">
        <div class="page-head-title">
          <slot name="title">
            <h1>{{ title }}</h1>
          </slot>
        </div>
        <slot name="corner" />
      </div>
      <slot name="lead">
        <p v-if="lead" class="lead">{{ lead }}</p>
      </slot>
      <div v-if="$slots.actions" class="actions">
        <slot name="actions" />
      </div>
    </div>
    <span class="drip band-drip" data-pigment="surface"></span>
  </div>
</template>

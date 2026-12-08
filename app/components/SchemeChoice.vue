<script setup lang="ts">
// The server can't know what this browser holds, so it marks no choice and takes none: the
// buttons wake up once the page is alive.
defineProps<{ labelledby: string, describedby?: string }>()

const { t } = useI18n()

const name = useId()
const { current, choose } = useScheme()
</script>

<template>
  <div class="list-chooser-options" role="radiogroup" :aria-labelledby="labelledby" :aria-describedby="describedby">
    <label v-for="scheme in SCHEMES" :key="scheme" class="list-chooser-option">
      <input type="radio" :name="name" :value="scheme" :checked="current === scheme" :disabled="current === null" @change="choose(scheme)">
      <span>{{ t(SCHEME_LABEL[scheme]) }}</span>
    </label>
  </div>
</template>

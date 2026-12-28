<script setup lang="ts">
const PATHS = {
  'share': 'M12 15V4m0 0L8 8m4-4 4 4M5 12v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6',
  'import': 'M12 4v11m0 0-4-4m4 4 4-4M5 12v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6',
  'close': 'M6 6l12 12M18 6 6 18',
  'link': 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  'feed': 'M5 5a14 14 0 0 1 14 14M5 11.5a7.5 7.5 0 0 1 7.5 7.5M5.5 18.5h.01',
  'plus': 'M12 5v14M5 12h14',
  'minus': 'M5 12h14',
  'image': 'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 16l4.5-4.5 4 4L15 13l5 5M8.6 9h.01',
  'pencil': 'M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19l-4 1z',
  'add-to-list': 'M4 6h11M4 12h8M4 18h6M17 13v7M13.5 16.5h7',
  'chevron': 'M6 9l6 6 6-6',
  'check': 'M5 12.5l4.5 4.5L19 7.5',
  'expand': 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7',
  'message': 'M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-6l-4 3.5V17H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z',
  'mail': 'M5 5.5h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2zM3.5 7.5 12 13l8.5-5.5',
  'bell': 'M6 16V10.5a6 6 0 0 1 12 0V16l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0',
  'gift': 'M5 12v8h14v-8M3.5 8h17v4h-17zM12 8v12M12 8S11 3.5 8.5 3.5a2.2 2.2 0 0 0 0 4.5zM12 8s1-4.5 3.5-4.5a2.2 2.2 0 0 1 0 4.5z',
  'grip': 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
} as const

export type IconName = keyof typeof PATHS

defineProps<{ name: IconName }>()
</script>

<template>
  <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path :d="PATHS[name]" />
  </svg>
</template>

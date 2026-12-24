<script setup lang="ts">
import type { ViewedPicture } from '~/composables/usePictureViewer'

const { t } = useI18n()

const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const frame = useTemplateRef<HTMLElement>('frame')
const image = useTemplateRef<HTMLImageElement>('image')
const picture = ref<ViewedPicture | null>(null)
const size = ref<{ width: number, height: number } | null>(null)
const zoomWidth = ref<number | null>(null)
const canZoom = ref(false)

const sizeOf = (from: HTMLImageElement | null | undefined) =>
  from?.naturalWidth && from.naturalHeight ? { width: from.naturalWidth, height: from.naturalHeight } : null

function zoomedWidth(): number | null {
  const fit = image.value?.getBoundingClientRect().width
  if (!fit || !size.value) return null
  const wide = Math.min(fit * 3, size.value.width * 2)
  return wide >= fit * 1.25 ? Math.round(wide) : null
}

async function measure() {
  await nextTick()
  if (zoomWidth.value === null) canZoom.value = zoomedWidth() !== null
}

async function open(next: ViewedPicture, from?: HTMLImageElement | null) {
  picture.value = next
  size.value = sizeOf(from)
  zoomWidth.value = null
  await nextTick()
  dialog.value?.showModal()
  measure()
}

function onLoad() {
  size.value = sizeOf(image.value)
  measure()
}

const shape = computed(() => size.value && {
  '--ratio': size.value.width / size.value.height,
  '--natural': size.value.width,
  'inlineSize': zoomWidth.value === null ? undefined : `${zoomWidth.value}px`,
})

async function toggleZoom(at?: { x: number, y: number }) {
  const shown = image.value?.getBoundingClientRect()
  if (!shown) return
  if (zoomWidth.value !== null) {
    zoomWidth.value = null
    return
  }
  const wide = zoomedWidth()
  if (wide === null) return
  const spot = at ? { x: (at.x - shown.left) / shown.width, y: (at.y - shown.top) / shown.height } : { x: 0.5, y: 0.5 }
  zoomWidth.value = wide
  await nextTick()
  const box = frame.value
  const now = image.value
  if (!box || !now) return
  const view = box.getBoundingClientRect()
  box.scrollLeft = spot.x * now.offsetWidth - (at ? at.x - view.left : box.clientWidth / 2)
  box.scrollTop = spot.y * now.offsetHeight - (at ? at.y - view.top : box.clientHeight / 2)
}

let drag: { x: number, y: number, left: number, top: number } | null = null
let dragged = false

function onPointerDown(event: PointerEvent) {
  dragged = false
  if (event.pointerType !== 'mouse' || event.button !== 0 || zoomWidth.value === null || !frame.value) return
  drag = { x: event.clientX, y: event.clientY, left: frame.value.scrollLeft, top: frame.value.scrollTop }
  frame.value.setPointerCapture(event.pointerId)
}

function onPointerMove(event: PointerEvent) {
  if (!drag || !frame.value) return
  const moved = { x: event.clientX - drag.x, y: event.clientY - drag.y }
  if (Math.abs(moved.x) + Math.abs(moved.y) > 4) dragged = true
  frame.value.scrollLeft = drag.left - moved.x
  frame.value.scrollTop = drag.top - moved.y
}

function onPointerUp() {
  drag = null
}

function onPictureClick(event: MouseEvent) {
  if (dragged) return
  toggleZoom(event.detail === 0 ? undefined : { x: event.clientX, y: event.clientY })
}

// `closedby="any"` closes it on a click beside it where the browser knows that attribute. This
// also does so where it doesn't (Safari), and for the strip beside the buttons.
function onClick(event: MouseEvent) {
  if (event.target === dialog.value) dialog.value?.close()
}

// The picture leaves the page with the dialog, once the dialog has faded out (app.css, "Popups
// coming and going"); without that fade, at once. `close` arrives a moment after the dialog
// closed; one that was opened again by then keeps its picture.
async function onClose() {
  if (dialog.value?.open) return
  await Promise.allSettled(dialog.value?.getAnimations().map(animation => animation.finished) ?? [])
  if (dialog.value?.open) return
  picture.value = null
  zoomWidth.value = null
}

defineExpose({ open })
</script>

<template>
  <dialog ref="dialog" class="picture-viewer" closedby="any" :aria-label="picture ? t('wish.pictureOf', { title: picture.title }) : undefined" @click="onClick" @close="onClose">
    <div v-if="picture" class="picture-viewer-body">
      <div class="picture-viewer-head">
        <artui-button v-if="canZoom">
          <button data-variant="secondary" data-size="s" type="button" @click="toggleZoom()">{{ zoomWidth === null ? t('wish.pictureZoomIn') : t('wish.pictureZoomOut') }}</button>
        </artui-button>
        <artui-button>
          <button data-size="s" type="button" autofocus @click="dialog?.close()">{{ t('share.close') }}</button>
        </artui-button>
      </div>
      <div
        ref="frame"
        class="picture-viewer-frame"
        :class="{ zoomed: zoomWidth !== null, zoomable: canZoom }"
        :tabindex="zoomWidth === null ? undefined : 0"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerUp"
        @click="onPictureClick"
      >
        <img ref="image" :src="picture.src" alt="" draggable="false" :style="shape ?? undefined" :hidden="!shape" @load="onLoad">
      </div>
    </div>
  </dialog>
</template>

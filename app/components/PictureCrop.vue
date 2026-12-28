<script setup lang="ts">
import type { CropBox } from '#shared/utils/crop'

const { t } = useI18n()
const id = useId()

const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const stage = useTemplateRef<HTMLElement>('stage')
const circle = useTemplateRef<HTMLElement>('circle')
const source = ref('')
const size = ref({ width: 1, height: 1 })
const view = ref({ ...CROP_START })
let answer: ((box: CropBox | null) => void) | null = null
let asker: HTMLElement | null = null

/** Asks which part of the picture to take. Null when someone leaves without choosing. */
async function ask(picture: Blob, from: HTMLElement | null): Promise<CropBox | null> {
  const url = URL.createObjectURL(picture)
  const image = new Image()
  image.src = url
  try {
    await image.decode()
  }
  catch (error) {
    URL.revokeObjectURL(url)
    throw error
  }
  if (!dialog.value) {
    URL.revokeObjectURL(url)
    return null
  }
  forget()
  source.value = url
  size.value = { width: image.naturalWidth, height: image.naturalHeight }
  view.value = { ...CROP_START }
  asker = from
  await nextTick()
  dialog.value.showModal()
  return new Promise((resolve) => {
    answer = resolve
  })
}

function forget() {
  if (source.value) URL.revokeObjectURL(source.value)
  source.value = ''
}
onBeforeUnmount(() => {
  answer?.(null)
  forget()
})

function onClose() {
  const yes = dialog.value?.returnValue === 'confirm'
  if (dialog.value) dialog.value.returnValue = ''
  fingers.clear()
  asker?.focus()
  answer?.(yes ? cropBox(size.value, view.value) : null)
  answer = null
}

const place = computed(() => {
  const box = cropBox(size.value, view.value)
  return {
    inlineSize: `${100 / box.width}%`,
    blockSize: `${100 / box.height}%`,
    insetInlineStart: `${-100 * box.left / box.width}%`,
    insetBlockStart: `${-100 * box.top / box.height}%`,
  }
})

// One finger moves the picture. Two move it with the point between them, and zoom by how far
// they go apart.
const fingers = new Map<number, { x: number, y: number }>()
const held = ref(false)

function grip() {
  const [one, two] = [...fingers.values()]
  if (!one) return null
  return two
    ? { x: (one.x + two.x) / 2, y: (one.y + two.y) / 2, apart: Math.hypot(one.x - two.x, one.y - two.y) }
    : { ...one, apart: 0 }
}

/** From the middle of the circle, in widths of the circle. */
function fromMiddle(x: number, y: number) {
  const box = circle.value!.getBoundingClientRect()
  return { x: (x - box.left) / box.width - 0.5, y: (y - box.top) / box.height - 0.5 }
}

function onDown(event: PointerEvent) {
  if (event.button !== 0 || fingers.size === 2) return
  stage.value?.setPointerCapture(event.pointerId)
  fingers.set(event.pointerId, { x: event.clientX, y: event.clientY })
  held.value = true
}

function onMove(event: PointerEvent) {
  if (!fingers.has(event.pointerId) || !circle.value) return
  // Let go outside the window, where not every browser says so.
  if (event.pointerType === 'mouse' && !event.buttons) return onUp(event)
  const before = grip()!
  fingers.set(event.pointerId, { x: event.clientX, y: event.clientY })
  const now = grip()!
  const width = circle.value.offsetWidth
  view.value = moveCrop(size.value, view.value, (now.x - before.x) / width, (now.y - before.y) / width)
  if (before.apart && now.apart) {
    view.value = zoomCrop(size.value, view.value, view.value.zoom * now.apart / before.apart, fromMiddle(now.x, now.y))
  }
}

function onUp(event: PointerEvent) {
  fingers.delete(event.pointerId)
  held.value = fingers.size > 0
}

// A trackpad's pinch comes in as a wheel with ctrl held, in much smaller steps.
function onWheel(event: WheelEvent) {
  const lines = event.deltaMode === 1 ? 16 : 1
  const by = Math.min(60, Math.max(-60, event.deltaY * lines))
  view.value = zoomCrop(size.value, view.value, view.value.zoom * Math.exp(-by * (event.ctrlKey ? 0.01 : 0.003)), fromMiddle(event.clientX, event.clientY))
}

// The arrows push the picture the way they point, as a drag does.
const PUSH: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
function onKey(event: KeyboardEvent) {
  const push = PUSH[event.key]
  if (!push || event.altKey || event.ctrlKey || event.metaKey) return
  event.preventDefault()
  const step = event.shiftKey ? 0.2 : 0.04
  view.value = moveCrop(size.value, view.value, push[0] * step, push[1] * step)
}

// Each step of the slider zooms by the same factor, so it doesn't race at the start.
const STEPS = 60
const slid = computed(() => Math.round(STEPS * Math.log(view.value.zoom) / Math.log(CROP_ZOOM_MAX)))
function onSlide(event: Event) {
  const [step] = (event as CustomEvent<{ value: number[] }>).detail.value
  // The slider also answers a value that was set for it, after a pinch.
  if (step === undefined || step === slid.value) return
  view.value = zoomCrop(size.value, view.value, CROP_ZOOM_MAX ** (step / STEPS))
}

defineExpose({ ask })
</script>

<template>
  <dialog ref="dialog" class="dialog picture-crop" :aria-labelledby="`${id}-title`" @close="onClose">
    <h2 :id="`${id}-title`">{{ t('pictureCrop.title') }}</h2>
    <p :id="`${id}-hint`" class="picture-crop-hint">{{ t('pictureCrop.hint') }}</p>
    <div
      ref="stage"
      class="picture-crop-stage"
      role="application"
      tabindex="0"
      autofocus
      :aria-label="t('pictureCrop.stage')"
      :aria-describedby="`${id}-hint`"
      :data-held="held || undefined"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
      @lostpointercapture="onUp"
      @wheel.prevent="onWheel"
      @keydown="onKey"
    >
      <div ref="circle" class="picture-crop-circle">
        <img v-if="source" :src="source" alt="" draggable="false" :style="place">
      </div>
    </div>
    <div class="picture-crop-zoom">
      <AppIcon name="minus" />
      <artui-slider class="budget-slider" :aria-label="t('pictureCrop.zoom')" @artui-change="onSlide">
        <input type="range" min="0" :max="STEPS" step="1" :value="slid" :aria-label="t('pictureCrop.zoom')" :aria-valuetext="`${Math.round(view.zoom * 100)}%`">
      </artui-slider>
      <AppIcon name="plus" />
    </div>
    <form method="dialog" class="actions">
      <artui-button>
        <button data-variant="secondary" type="submit" value="cancel">{{ t('list.deleteCancel') }}</button>
      </artui-button>
      <artui-button>
        <button type="submit" value="confirm">{{ t('pictureCrop.save') }}</button>
      </artui-button>
    </form>
    <DialogClose />
  </dialog>
</template>

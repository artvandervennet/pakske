<script setup lang="ts">
interface ReelPerson { id: number, name: string, picture: string | null }

const props = defineProps<{ people: ReelPerson[], pick: ReelPerson }>()
const emit = defineEmits<{ landed: [] }>()

const { t } = useI18n()

/** How long the last name takes to land, its bounce included. The styles get it from here. */
const LAND_TIME = 600
/** How far the disc turns at each step, so it turns as fast as the names go by. */
const NOTCH = 60

// A few steps more or fewer, so that with two names the reel doesn't always start on the same one.
const reel = santaReel(props.people, props.pick, SANTA_REEL_STEPS + Math.floor(Math.random() * 4))
const waits = santaReelWaits(reel.length)
// Every name once, unseen in the window, so that it is as wide as the longest and the card
// keeps its size while they go by.
const names = [...new Set(reel.map(person => person.name))]

const step = ref(0)
const landed = ref(false)
// The disc turns to the next notch while a name rolls in. It is set a frame after the reel
// shows, so that the first turn moves too.
const moving = ref(false)
const last = computed(() => step.value === reel.length - 1)
const stay = computed(() => (last.value ? LAND_TIME : waits[step.value]!))
// For the styles: the first name that sets off from standing still, a blur while the names fly
// by, the name before the drawn one that seems to stop and then tips over, and the landing.
const pace = computed(() => {
  if (step.value === 0) return 'start'
  if (last.value) return 'land'
  if (step.value === reel.length - 2) return 'hold'
  return stay.value <= 100 ? 'fast' : undefined
})
let timer: ReturnType<typeof setTimeout> | undefined

function turn() {
  if (!last.value) {
    timer = setTimeout(() => {
      step.value++
      turn()
    }, waits[step.value])
    return
  }
  // A timer and not `animationend`, which never comes when nothing moves.
  timer = setTimeout(() => {
    landed.value = true
    emit('landed')
  }, LAND_TIME)
}

onMounted(() => {
  // So the picture is there at the landing, and not loaded only then.
  if (props.pick.picture) new Image().src = props.pick.picture
  requestAnimationFrame(() => (moving.value = true))
  turn()
})
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <PersonPicture v-if="landed" :person="pick" />
  <span
    v-else
    class="person-picture study santa-reel-disc"
    :data-pace="pace"
    :style="{ 'rotate': `${(moving ? step + 1 : step) * NOTCH}deg`, '--reel-step': `${stay}ms` }"
    aria-hidden="true"
  />
  <p class="santa-pick-who">
    <span class="santa-pick-for">{{ t('santa.pickFor') }}</span>
    <strong class="santa-pick-name">
      <span class="visually-hidden">{{ pick.name }}</span>
      <span class="santa-reel" :class="{ landed }" aria-hidden="true">
        <span v-for="name in names" :key="name" class="santa-reel-size">{{ name }}</span>
        <!-- After the landing it follows the pick, which a refresh can change. No white space
             inside art-stroke: it would show beside the name. -->
        <span
          :key="step"
          class="santa-reel-name"
          :data-was="landed ? undefined : reel[step - 1]?.name"
          :data-pace="pace"
          :style="{ '--reel-step': `${stay}ms` }"
        ><art-stroke v-if="landed" pigment="stroke" :seed="pick.id" animate>{{ pick.name }}</art-stroke><template v-else>{{ reel[step]!.name }}</template></span>
      </span>
    </strong>
  </p>
</template>

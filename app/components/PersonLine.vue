<script setup lang="ts">
import type { GivingLine } from '#shared/utils/giving'

const props = defineProps<{ line: GivingLine, label: string, reload: () => Promise<unknown> }>()
const emit = defineEmits<{
  mark: [key: string, path: string, inHand: boolean]
  deleteGift: [id: number]
  remove: []
}>()

const { t } = useI18n()
const localePath = useLocalePath()
const id = useId()
const nameId = `${id}-name`
const bodyId = `${id}-body`

const open = ref(false)
const noting = ref(false)
const toggle = useTemplateRef<HTMLButtonElement>('toggle')
const noteStart = useTemplateRef<HTMLButtonElement>('noteStart')

// The line folds open and shut as a wish does on a list. Shut it is hidden "until found", so
// a search in the page still finds a gift in it, and opens the line.
const body = useTemplateRef<HTMLElement>('body')
const { motion, press: fold, onTransitionDone } = useFoldMotion({ shown: () => open.value, part: () => body.value, stop: () => false })
const closing = computed(() => motion.value === 'closing')

// The number of bought gifts rolls to its new value, as the number on a wish's tick does.
const count = useTemplateRef<HTMLElement>('count')
const { motion: counting, was, mark: countMoved, onAnimationDone } = useTickMotion(() => count.value)
watch(() => props.line.bought, (now, before) => countMoved(before, now))

// A gift that is written down is kept under one name: a line it would not come back to has
// no place to write one.
const forName = computed(() => props.line.noteFor)
const lists = computed(() => (props.line.person?.kind === 'person' ? props.line.person.lists : []))

function press() {
  fold(() => (open.value = !open.value))
}
// The form goes once the line is shut, not while it still folds.
watch(() => open.value || closing.value, (shown) => {
  if (!shown) noting.value = false
})

async function endNote() {
  noting.value = false
  await nextTick()
  ;(noteStart.value ?? toggle.value)?.focus()
}

// A name they typed has to be typed again later, so that asks first. Someone with an account
// can be put back by name.
const confirm = useTemplateRef('confirm')
async function remove(from: HTMLElement) {
  if (props.line.person?.kind === 'name' && !(await confirm.value?.ask(from))) return
  emit('remove')
}

async function show() {
  open.value = true
  await nextTick()
  toggle.value?.focus()
  toggle.value?.scrollIntoView({ block: 'nearest' })
}
defineExpose({ show })
</script>

<template>
  <li class="given-person">
    <h3 class="given-head">
      <button ref="toggle" type="button" class="given-toggle" :aria-expanded="open ? 'true' : 'false'" :aria-controls="bodyId" @click="press">
        <span :id="nameId" class="given-name">{{ label }}</span>
        <span v-if="line.total === 0" class="given-count">{{ t('home.toFindNothing') }}</span>
        <span
          v-else
          ref="count"
          class="given-count some"
          :class="{ full: line.state === 'bought' }"
          :data-tick="counting ?? undefined"
          @animationend="onAnimationDone"
          @animationcancel="onAnimationDone"
        >
          <AppIcon v-if="line.state === 'bought'" name="check" />
          <span class="given-count-number" aria-hidden="true">
            <span :key="line.bought" class="given-count-figure" :data-was="counting ? was : undefined">{{ line.bought }}</span>/{{ line.total }}
          </span>
          <span class="visually-hidden">{{ t('home.lineCount', { bought: line.bought, total: line.total }) }}</span>
        </span>
        <span class="given-chevron"><AppIcon name="chevron" /></span>
      </button>
    </h3>
    <!-- No box of its own: hidden "until found" it is drawn as nothing, and a display or a
         padding on it would undo that. -->
    <div
      :id="bodyId"
      ref="body"
      class="given-body"
      :hidden="!open && !closing ? 'until-found' : false"
      :inert="closing || undefined"
      :data-fold="motion ?? undefined"
      @beforematch="open = true"
      @transitionend="onTransitionDone"
      @transitioncancel="onTransitionDone"
    >
      <div class="given-body-in">
        <template v-if="line.total">
          <!-- Each box is named with its gift; this is the same word for the eye, where a narrow row has no room for it. -->
          <p class="bought-title" aria-hidden="true">{{ t('home.bought') }}</p>
          <ul class="rows given-gifts" :aria-labelledby="nameId">
            <GivenRow
              v-for="wish in line.wishes"
              :key="wish.id"
              :wish="wish"
              @mark="inHand => emit('mark', `given:${wish.id}`, `/api/home/given/${wish.id}`, inHand)"
            />
            <GivenIdeaRow
              v-for="idea in line.ideas"
              :key="`idea-${idea.id}`"
              :idea="idea"
              @mark="inHand => emit('mark', `idea:${idea.id}`, `/api/home/ideas/${idea.id}`, inHand)"
            />
            <OwnGiftRow
              v-for="gift in line.own"
              :key="`own-${gift.id}`"
              :gift="gift"
              @mark="inHand => emit('mark', `gift:${gift.id}`, `/api/home/gifts/${gift.id}`, inHand)"
              @delete="emit('deleteGift', gift.id)"
            />
          </ul>
        </template>
        <GiftNote v-if="noting && forName" :for-name="forName" :reload="reload" @done="endNote" @cancel="endNote" />
        <button v-else-if="line.total && forName" ref="noteStart" type="button" class="quick-add-start given-note" :aria-describedby="nameId" @click="noting = true">
          <span class="quick-add-plus"><AppIcon name="plus" /></span>
          <span class="quick-add-label">{{ t('home.note') }}</span>
        </button>
        <div v-else-if="!line.total" class="given-actions">
          <NuxtLink v-for="list in lists" :key="list.token" class="button" data-size="s" :to="localePath(`/l/${list.token}`)" :aria-describedby="nameId"><span class="given-list">{{ list.title }}</span></NuxtLink>
          <artui-button v-if="forName">
            <button data-size="s" :data-variant="lists.length ? 'secondary' : undefined" ref="noteStart" type="button" :aria-describedby="nameId" @click="noting = true">{{ t('home.note') }}</button>
          </artui-button>
          <button
            v-if="line.person"
            type="button"
            class="icon-button given-off"
            :aria-label="t('home.toFindOff', { name: line.person.name })"
            @click="remove($event.currentTarget as HTMLElement)"
          >
            <AppIcon name="close" />
          </button>
        </div>
        <ConfirmDialog
          v-if="line.person?.kind === 'name'"
          ref="confirm"
          :title="t('home.toFindDeleteTitle', { name: line.person.name })"
          :body="t('home.toFindDeleteBody')"
          :confirm="t('home.ownDelete')"
        />
      </div>
    </div>
  </li>
</template>

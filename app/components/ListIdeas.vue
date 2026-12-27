<script setup lang="ts">
import type { Idea } from '#shared/schemas/list'

const props = defineProps<{ token: string, ideas: Idea[], refresh: () => Promise<unknown> }>()

const { t } = useI18n()
const { parse } = useApiError()

// Apart from the list's own changes: those are kept by the number of a wish, and an idea can
// have the same one.
const changes = useChanges(props.refresh)
const list = injectListChanges()
const shown = computed(() => props.ideas
  .filter(idea => !changes.gone(`${idea.id}:gone`))
  .map((idea): Idea => ({
    ...idea,
    title: changes.shown(`${idea.id}:title`, idea.title),
    description: changes.shown(`${idea.id}:description`, idea.description),
    urls: changes.shown(`${idea.id}:urls`, idea.urls),
    quantity: changes.shown(`${idea.id}:quantity`, idea.quantity),
    price: changes.shown(`${idea.id}:price`, idea.price),
    giving: changes.shown(`${idea.id}:giving`, idea.giving),
    image: changes.gone(`${idea.id}:image`) ? null : idea.image,
  })))

const heading = useTemplateRef<HTMLElement>('heading')
const open = reactive(new Set<number>())
const status = ref('')
const error = ref('')

// The home page links to one idea; the server never sees the part after #.
onMounted(async () => {
  const id = Number(/^#idea-(\d+)$/.exec(location.hash)?.[1])
  if (!props.ideas.some(idea => idea.id === id)) return
  open.add(id)
  await nextTick()
  document.getElementById(`idea-${id}`)?.scrollIntoView({ block: 'start' })
})

const adding = ref(false)
const addError = ref('')
async function add(text: string) {
  adding.value = true
  addError.value = ''
  const { title, urls, titleFromLink } = wishFromText(text)
  try {
    await list.track($fetch(`/api/lists/${props.token}/ideas`, { method: 'POST', body: { title, urls, ...(titleFromLink ? { titleFromLink } : {}) } }))
    await changes.reload()
  }
  catch (failure) {
    const parsed = parse(failure)
    addError.value = parsed.fields.title ?? parsed.fields.urls ?? parsed.message
  }
  finally {
    adding.value = false
  }
}

async function remove(idea: Idea) {
  error.value = ''
  const done = t('ideas.deleted', { title: idea.title })
  status.value = done
  const answer = list.track(changes.change(`${idea.id}:gone`, true, () => $fetch(`/api/lists/${props.token}/ideas/${idea.id}`, { method: 'DELETE' }).catch(notFoundIsDone)))
  await nextTick()
  heading.value?.focus()
  const failure = await answer
  if (failure === null) return
  if (status.value === done) status.value = ''
  error.value = parse(failure).message
}

function toggle(id: number) {
  if (!open.delete(id)) open.add(id)
}
</script>

<template>
  <section id="ideas" class="band section" data-paint="2" aria-labelledby="ideas-title">
    <div class="inner">
      <div class="section-head">
        <h2 id="ideas-title" ref="heading" class="section-title" tabindex="-1">{{ t('ideas.title') }}</h2>
      </div>
      <div class="section-body">
        <p class="muted thread-lead">{{ t('ideas.lead') }}</p>
        <!-- Always there, so the words are announced when they appear. -->
        <p class="visually-hidden" role="status">{{ status }}</p>
        <p v-if="error" class="form-message" role="alert">{{ error }}</p>
        <ul class="wish-list">
          <IdeaRow
            v-for="idea in shown"
            :key="idea.id"
            :idea="idea"
            :token="token"
            :open="open.has(idea.id)"
            :changes="changes"
            @toggle="toggle(idea.id)"
            @delete="remove(idea)"
          />
          <li class="wish-add">
            <QuickAdd :label="t('ideas.add')" :field-label="t('ideas.new')" :pending="adding" :error="addError" @add="add" />
          </li>
        </ul>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import type { RequestsView } from '#shared/schemas/friends'
import type { NoticeView } from '#shared/schemas/list'

type FriendRequest = RequestsView['incoming'][number]

defineProps<{ notices: NoticeView[], requests: FriendRequest[], busy: string | null }>()
defineEmits<{ accept: [request: FriendRequest], decline: [request: FriendRequest], undo: [notice: NoticeView], dismiss: [notice: NoticeView] }>()

const { t, locale } = useI18n()
const localePath = useLocalePath()

const now = new Date()
const when = (iso: string) => ago(new Date(iso), now, locale.value)

function destination(notice: NoticeView) {
  if (notice.santa) return localePath(`/s/${notice.santa}`)
  if (notice.token && (notice.kind === 'list_message' || notice.kind === 'message_answered')) return { path: localePath(`/l/${notice.token}`), hash: '#messages' }
  if (notice.token) return localePath(`/l/${notice.token}${notice.wishId === null ? '' : `#wish-${notice.wishId}`}`)
  if (notice.kind === 'friend_accepted' || notice.kind === 'friend_link_used') return { path: localePath('/friends'), hash: `#friend-${notice.actorId}` }
  return null
}
</script>

<template>
  <ul class="notice-list">
    <li v-for="request in requests" :key="request.id" class="notice-item" :class="{ fresh: request.fresh }">
      <PersonPicture :person="{ id: request.fromId, picture: null }" />
      <div class="notice-main">
        <p :id="`request-${request.id}`" class="notice-text">{{ t('friends.wants', { name: request.from }) }}</p>
        <p class="notice-meta"><template v-if="request.via">{{ t('friends.via', { title: request.via }) }} · </template>{{ when(request.createdAt) }}</p>
        <div class="notice-acts">
          <artui-button>
            <button data-size="s" type="button" :aria-describedby="`request-${request.id}`" :aria-disabled="busy ? 'true' : undefined" @click="$emit('accept', request)">{{ t('friends.accept') }}</button>
          </artui-button>
          <artui-button>
            <button data-size="s" data-variant="secondary" type="button" :aria-describedby="`request-${request.id}`" :aria-disabled="busy ? 'true' : undefined" @click="$emit('decline', request)">{{ t('friends.decline') }}</button>
          </artui-button>
        </div>
      </div>
    </li>
    <li v-for="notice in notices" :key="notice.id" class="notice-item" :class="{ fresh: notice.fresh }">
      <span v-if="notice.kind === 'list_message'" class="person-picture nobody" aria-hidden="true"><AppIcon name="message" /></span>
      <PersonPicture v-else :person="{ id: notice.actorId, picture: notice.picture }" />
      <div class="notice-main">
        <p :id="`notice-${notice.id}`" class="notice-text">
          <NuxtLink v-if="!notice.invite && destination(notice)" class="notice-link" :to="destination(notice)!">{{ noticeLine(notice, t) }}</NuxtLink>
          <template v-else>{{ noticeLine(notice, t) }}</template>
        </p>
        <p class="notice-meta">{{ when(notice.createdAt) }}</p>
        <div v-if="notice.invite || notice.canUndo" class="notice-acts">
          <NuxtLink v-if="notice.invite" class="button" data-size="s" :to="localePath(`/j/${notice.invite}`)" :aria-describedby="`notice-${notice.id}`">{{ t('notice.view') }}</NuxtLink>
          <artui-button v-if="notice.canUndo">
            <button data-size="s" data-variant="secondary" type="button" :aria-describedby="`notice-${notice.id}`" @click="$emit('undo', notice)">{{ t('notice.undo') }}</button>
          </artui-button>
        </div>
      </div>
      <button type="button" class="icon-button notice-close" :aria-label="t('notice.dismiss')" :aria-describedby="`notice-${notice.id}`" @click="$emit('dismiss', notice)">
        <AppIcon name="close" />
      </button>
    </li>
  </ul>
</template>

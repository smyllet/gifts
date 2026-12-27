<script setup lang="ts">
import { Link } from '@adonisjs/inertia/vue'
import { Bell } from 'lucide-vue-next'
import type { NotificationsLink } from '~/types'

/** On a phone only: a computer has the same link in its sidebar. */
defineProps<{ notifications: NotificationsLink }>()
</script>

<template>
  <Link
    v-if="!notifications.current"
    class="topbar-bell"
    :href="notifications.href"
    :aria-label="[notifications.label, notifications.unread?.label].filter(Boolean).join(', ')"
  >
    <Bell aria-hidden="true" />
    <span v-if="notifications.unread" class="news-count">{{ notifications.unread.shown }}</span>
  </Link>
</template>

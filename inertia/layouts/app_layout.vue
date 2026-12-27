<script setup lang="ts">
import { Link } from '@adonisjs/inertia/vue'
import { Bell } from 'lucide-vue-next'
import type { Component } from 'vue'
import NetworkNotice from '~/components/network_notice.vue'
import AdminNavigation from './admin_navigation.vue'
import NotificationsBell from './notifications_bell.vue'
import type { AdminNavigation as AdminLinks, NotificationsLink } from '~/types'

defineProps<{
  title: string
  brand?: string
  brandInitial?: string
  adminNavigation?: AdminLinks
  notifications?: NotificationsLink
  withoutBell?: boolean
  mobileCurrent?: string
  titleInContent?: boolean
  navigationLabel: string
  skipLabel: string
  items: Array<{ href: string; label: string; icon: Component; current?: boolean }>
}>()
</script>

<template>
  <div class="app-layout">
    <a class="skip-link" href="#main-content">{{ skipLabel }}</a>
    <div class="app-content">
      <header v-if="$slots.hero" class="list-header">
        <div class="topbar">
          <slot name="back" />
          <NotificationsBell v-if="notifications && !withoutBell" :notifications="notifications" />
          <slot name="actions" />
        </div>
        <slot name="hero" />
      </header>
      <header v-else class="topbar">
        <slot name="back" />
        <h1 v-if="!titleInContent" class="page-title">
          <slot name="title">{{ title }}</slot>
        </h1>
        <NotificationsBell v-if="notifications && !withoutBell" :notifications="notifications" />
        <slot name="actions" />
      </header>
      <main id="main-content" tabindex="-1"><slot /></main>
    </div>
    <div class="app-sidebar">
      <div v-if="brand" class="brand sidebar-brand">
        <span class="brand-mark" aria-hidden="true">{{ brandInitial }}</span>{{ brand }}
      </div>
      <nav class="app-navigation" :aria-label="navigationLabel">
        <Link
          v-for="item in items"
          :key="item.href"
          :href="item.href"
          :data-mobile-current="item.href === mobileCurrent || undefined"
          :aria-current="item.current ? 'page' : undefined"
        >
          <component :is="item.icon" aria-hidden="true" />
          {{ item.label }}
        </Link>
        <Link
          v-if="notifications"
          class="sidebar-link"
          :href="notifications.href"
          :aria-current="notifications.current ? 'page' : undefined"
        >
          <Bell aria-hidden="true" />
          {{ notifications.label }}
          <template v-if="notifications.unread">
            <span class="news-count" aria-hidden="true">{{ notifications.unread.count }}</span>
            <span class="sr-only">{{ notifications.unread.label }}</span>
          </template>
        </Link>
      </nav>
      <AdminNavigation v-if="adminNavigation" :navigation="adminNavigation" sidebar />
    </div>
    <NetworkNotice />
  </div>
</template>

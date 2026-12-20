<script setup lang="ts">
import { Link } from '@adonisjs/inertia/vue'
import { usePage } from '@inertiajs/vue3'
import { UserRoundCog, UsersRound } from 'lucide-vue-next'
import type { AdminNavigation } from '~/types'

defineProps<{ navigation: AdminNavigation; sidebar?: boolean }>()
const page = usePage()
const icons = { people: UserRoundCog, groups: UsersRound }
</script>

<template>
  <nav :class="sidebar ? 'admin-sidebar' : 'admin-links'" :aria-label="navigation.label">
    <p v-if="sidebar" class="nav-title">{{ navigation.label }}</p>
    <Link
      v-for="key in ['people', 'groups'] as const"
      :key="key"
      :href="navigation[key].href"
      :aria-current="page.component === `admin/${key}/index` ? 'page' : undefined"
      :data-section-current="page.component.startsWith(`admin/${key}/`) || undefined"
    >
      <component :is="icons[key]" v-if="sidebar" aria-hidden="true" />
      {{ navigation[key].label }}
    </Link>
  </nav>
</template>

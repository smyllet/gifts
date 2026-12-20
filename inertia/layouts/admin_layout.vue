<script setup lang="ts">
import { Link } from '@adonisjs/inertia/vue'
import { Head, usePage } from '@inertiajs/vue3'
import { House, UserRound } from 'lucide-vue-next'
import AppLayout from './app_layout.vue'
import type { AdminPage } from '~/types'

defineProps<{ page: AdminPage }>()
const current = usePage()
</script>

<template>
  <Head :title="`${page.title} - ${page.brand}`" />
  <AppLayout
    :title="page.title"
    :navigation-label="page.navigationLabel"
    :skip-label="page.skipLabel"
    :items="[
      { href: page.homeUrl, label: page.homeLabel, icon: House },
      { href: page.meUrl, label: page.meLabel, icon: UserRound },
    ]"
  >
    <div class="me-page admin-page">
      <nav class="admin-links" :aria-label="page.adminLabel">
        <Link
          :href="page.peopleUrl"
          :aria-current="current.component === 'admin/people/index' ? 'page' : undefined"
        >
          {{ page.labels.people }}
        </Link>
        <Link
          :href="page.groupsUrl"
          :aria-current="current.component === 'admin/groups/index' ? 'page' : undefined"
        >
          {{ page.labels.groups }}
        </Link>
      </nav>
      <slot />
    </div>
  </AppLayout>
</template>

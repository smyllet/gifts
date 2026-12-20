<script setup lang="ts">
import { ChevronRight, UserRound } from 'lucide-vue-next'
import Card from '~/components/ui/card.vue'
import { Link } from '@adonisjs/inertia/vue'
import { router } from '@inertiajs/vue3'
import AdminAction from '~/components/admin_action.vue'
import AdminLayout from '~/layouts/admin_layout.vue'
import type { AdminPage } from '~/types'

const props = defineProps<
  AdminPage & {
    createUrl: string
    people: Array<{ name: string; href: string; unmanaged: boolean }>
    groups: Array<{ id: string; name: string }>
  }
>()
</script>

<template>
  <AdminLayout :page="props">
    <template #actions>
      <AdminAction
        :title="labels.create_person!"
        :labels="labels"
        method="POST"
        :url="createUrl"
        field="name"
        :groups="groups"
        :submit-label="labels.create"
        primary
      />
    </template>
    <Card v-if="!people.length" class="empty-card">{{ labels.empty_people }}</Card>
    <Card v-else as="ul" class="admin-list">
      <li v-for="person in people" :key="person.href" class="admin-row">
        <Link
          :href="person.href"
          class="admin-row-link"
          :on-success="() => router.remember(adminNavigation.people.href, 'admin-index')"
        >
          <UserRound class="row-icon" aria-hidden="true" />
          <span class="row-label">
            <bdi>{{ person.name }}</bdi>
            <small v-if="person.unmanaged">{{ labels.unmanaged }}</small>
          </span>
          <ChevronRight class="row-arrow" aria-hidden="true" />
        </Link>
      </li>
    </Card>
  </AdminLayout>
</template>

<script setup lang="ts">
import { ChevronRight, Plus } from 'lucide-vue-next'
import PersonAvatar from '~/components/person_avatar.vue'
import PersonBadges from '~/components/person_badges.vue'
import Card from '~/components/ui/card.vue'
import { Link } from '@adonisjs/inertia/vue'
import { router } from '@inertiajs/vue3'
import AdminAction from '~/components/admin_action.vue'
import AdminLayout from '~/layouts/admin_layout.vue'
import type { AdminPage, PersonAppearance } from '~/types'

const props = defineProps<
  AdminPage & {
    createUrl: string
    people: Array<PersonAppearance & { href: string; groups: string[]; badges: string[] }>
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
        :icon="Plus"
        :short-label="labels.create"
        primary
      />
    </template>
    <Card v-if="!people.length" class="empty-card">{{ labels.empty_people }}</Card>
    <Card v-else as="ul" class="admin-list">
      <li v-for="person in people" :key="person.href" class="admin-row">
        <Link
          :href="person.href"
          class="admin-row-link person-row-link"
          :on-success="() => router.remember(adminNavigation.people.href, 'admin-index')"
        >
          <PersonAvatar :name="person.name" :color="person.color" :shape="person.shape" />
          <bdi class="person-row-name">{{ person.name }}</bdi>
          <span class="person-row-details">
            <small v-if="person.groups.length" class="row-description">{{
              person.groups.join(', ')
            }}</small>
            <PersonBadges v-if="person.badges.length" :badges="person.badges" :labels="labels" />
          </span>
          <ChevronRight class="row-arrow" aria-hidden="true" />
        </Link>
      </li>
    </Card>
  </AdminLayout>
</template>

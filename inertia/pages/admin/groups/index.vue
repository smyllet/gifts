<script setup lang="ts">
import { ChevronRight, Plus, UsersRound } from 'lucide-vue-next'
import Card from '~/components/ui/card.vue'
import { Link } from '@adonisjs/inertia/vue'
import { router } from '@inertiajs/vue3'
import PersonAvatar from '~/components/person_avatar.vue'
import AdminAction from '~/components/admin_action.vue'
import AdminLayout from '~/layouts/admin_layout.vue'
import type { AdminPage, ManagerChoice } from '~/types'

const props = defineProps<
  AdminPage & {
    createUrl: string
    groups: Array<{ name: string; href: string; members: ManagerChoice[] }>
  }
>()
</script>

<template>
  <AdminLayout :page="props">
    <template #actions>
      <AdminAction
        :title="labels.create_group!"
        :labels="labels"
        method="POST"
        :url="createUrl"
        field="name"
        :submit-label="labels.create"
        :icon="Plus"
        :short-label="labels.create"
        primary
      />
    </template>
    <Card v-if="!groups.length" class="empty-card">{{ labels.empty_groups }}</Card>
    <Card v-else as="ul" class="admin-list">
      <li v-for="group in groups" :key="group.href" class="admin-row">
        <Link
          :href="group.href"
          class="admin-row-link"
          :on-success="() => router.remember(adminNavigation.groups.href, 'admin-index')"
        >
          <UsersRound class="row-icon" aria-hidden="true" />
          <span class="row-label">
            <span class="row-label">
              <bdi>{{ group.name }}</bdi>
              <small v-if="group.members.length" class="row-description group-members">
                <span
                  v-for="(member, index) in group.members"
                  :key="member.id"
                  class="person-reference"
                >
                  <PersonAvatar :name="member.name" :color="member.color" :shape="member.shape" />
                  <span
                    ><bdi>{{ member.name }}</bdi
                    >{{ index < group.members.length - 1 ? ',' : '' }}</span
                  >
                </span>
              </small>
            </span>
          </span>
          <ChevronRight class="row-arrow" aria-hidden="true" />
        </Link>
      </li>
    </Card>
  </AdminLayout>
</template>

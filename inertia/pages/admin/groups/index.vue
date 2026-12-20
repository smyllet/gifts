<script setup lang="ts">
import { Link } from '@adonisjs/inertia/vue'
import AdminAction from '~/components/admin_action.vue'
import AdminLayout from '~/layouts/admin_layout.vue'
import type { AdminPage } from '~/types'

const props = defineProps<
  AdminPage & {
    createUrl: string
    groups: Array<{ name: string; href: string }>
  }
>()
</script>

<template>
  <AdminLayout :page="props">
    <AdminAction
      :title="labels.create_group!"
      :labels="labels"
      method="POST"
      :url="createUrl"
      field="name"
      :submit-label="labels.create"
      primary
    />
    <p v-if="!groups.length">{{ labels.empty_groups }}</p>
    <ul v-else class="device-list">
      <li v-for="group in groups" :key="group.href" class="device-card">
        <Link :href="group.href"
          ><bdi>{{ group.name }}</bdi></Link
        >
      </li>
    </ul>
  </AdminLayout>
</template>

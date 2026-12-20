<script setup lang="ts">
import { Link } from '@adonisjs/inertia/vue'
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
    <p v-if="!people.length">{{ labels.empty_people }}</p>
    <ul v-else class="device-list">
      <li v-for="person in people" :key="person.href" class="device-card">
        <Link :href="person.href"
          ><bdi>{{ person.name }}</bdi></Link
        >
        <p v-if="person.unmanaged">{{ labels.unmanaged }}</p>
      </li>
    </ul>
  </AdminLayout>
</template>

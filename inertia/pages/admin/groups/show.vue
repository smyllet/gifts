<script setup lang="ts">
import { Link } from '@adonisjs/inertia/vue'
import AdminAction from '~/components/admin_action.vue'
import AdminLayout from '~/layouts/admin_layout.vue'
import type { AdminPage } from '~/types'

const props = defineProps<
  AdminPage & {
    members: Array<{
      name: string
      href: string
      removeUrl: string
      removeLabel: string
      removeHelp: string
    }>
    candidates: Array<{ id: string; name: string }>
    addUrl: string
    updateUrl: string
    deleteUrl: string
  }
>()
</script>

<template>
  <AdminLayout :page="props">
    <AdminAction
      v-if="candidates.length"
      :title="labels.add_person!"
      :labels="labels"
      method="POST"
      :url="addUrl"
      field="select"
      :choices="candidates"
      primary
    />
    <section class="device-fields" aria-labelledby="group-people">
      <h2 id="group-people">{{ labels.people }}</h2>
      <p v-if="!members.length">{{ labels.empty_people }}</p>
      <ul v-else class="device-list">
        <li v-for="member in members" :key="member.href" class="device-card">
          <Link :href="member.href"
            ><bdi>{{ member.name }}</bdi></Link
          >
          <AdminAction
            :title="member.removeLabel"
            :labels="labels"
            method="DELETE"
            :url="member.removeUrl"
            :help="member.removeHelp"
          />
        </li>
      </ul>
    </section>
    <AdminAction
      :title="labels.rename!"
      :labels="labels"
      method="PUT"
      :url="updateUrl"
      field="name"
      :initial="title"
      :submit-label="labels.save"
    />
    <AdminAction
      :title="labels.delete_group!"
      :labels="labels"
      method="DELETE"
      :url="deleteUrl"
      :help="labels.delete_group_help"
    />
  </AdminLayout>
</template>

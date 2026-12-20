<script setup lang="ts">
import { Link } from '@adonisjs/inertia/vue'
import { ref } from 'vue'
import AdminAction from '~/components/admin_action.vue'
import ManagerList from '~/components/manager_list.vue'
import AdminLayout from '~/layouts/admin_layout.vue'
import type { AdminPage, ManagerChoice, ManagerEntry } from '~/types'

const props = defineProps<
  AdminPage & {
    updateUrl: string
    linkUrl: string
    deleteUrl: string | null
    rightsUrl: string | null
    kind: 'invitation' | 'recovery'
    pending: string | null
    isAdmin: boolean
    unmanaged: boolean
    managerWarning: string | null
    managers: ManagerEntry[]
    managerChoices: ManagerChoice[]
    managerStoreUrl: string
    managerLabels: Record<string, string>
    groups: Array<{ name: string; href: string }>
  }
>()
const managerStatus = ref('')
</script>

<template>
  <AdminLayout :page="props">
    <p v-if="isAdmin">{{ labels.admin_badge }}</p>
    <p v-if="unmanaged">{{ labels.unmanaged }}</p>
    <p v-if="pending">
      {{ labels[kind === 'invitation' ? 'pending_invitation' : 'pending_recovery'] }} ·
      {{ pending }}
    </p>
    <AdminAction
      :title="labels[kind === 'invitation' ? 'invite' : 'recover']!"
      :labels="labels"
      method="POST"
      :url="linkUrl"
      :link-kind="kind"
      :help="kind === 'recovery' ? labels.recover_help : undefined"
      primary
    />
    <AdminAction
      v-if="pending"
      :title="labels.cancel_link!"
      :labels="labels"
      method="DELETE"
      :url="linkUrl"
      :help="labels.cancel_link_help"
    />
    <section class="device-fields" aria-labelledby="person-groups">
      <h2 id="person-groups">{{ labels.groups }}</h2>
      <p v-if="!groups.length">{{ labels.empty_groups }}</p>
      <ul v-else class="device-list">
        <li v-for="group in groups" :key="group.href" class="device-card">
          <Link :href="group.href"
            ><bdi>{{ group.name }}</bdi></Link
          >
        </li>
      </ul>
    </section>
    <section class="device-fields" aria-labelledby="admin-managers">
      <h2 id="admin-managers" tabindex="-1">{{ managerLabels.title }}</h2>
      <p class="device-status" aria-live="polite" aria-atomic="true">{{ managerStatus }}</p>
      <p v-if="managerWarning">{{ managerWarning }}</p>
      <ManagerList
        :people="managers"
        :labels="labels"
        :empty="managerLabels.empty!"
        :help="managerLabels.remove_help!"
        focus-target="admin-managers"
        :announce="(message) => (managerStatus = message)"
      />
      <AdminAction
        v-if="managerChoices.length"
        :title="managerLabels.add!"
        :labels="labels"
        method="POST"
        :url="managerStoreUrl"
        field="select"
        :choices="managerChoices"
        focus-target="admin-managers"
        :announce="(message) => (managerStatus = message)"
      />
      <p v-else>{{ managerLabels.no_choices }}</p>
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
      v-if="rightsUrl"
      :title="labels[isAdmin ? 'remove_admin' : 'make_admin']!"
      :labels="labels"
      method="PUT"
      :url="rightsUrl"
      :admin-right="!isAdmin"
    />
    <AdminAction
      v-if="deleteUrl"
      :title="labels.delete_person!"
      :labels="labels"
      method="DELETE"
      :url="deleteUrl"
      field="exact"
      :help="labels.delete_person_help"
    />
  </AdminLayout>
</template>

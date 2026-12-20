<script setup lang="ts">
import { Link } from '@adonisjs/inertia/vue'
import { ref } from 'vue'
import {
  ChevronRight,
  Link2,
  Pencil,
  Plus,
  ShieldCheck,
  ShieldOff,
  Trash2,
  TriangleAlert,
  UsersRound,
} from 'lucide-vue-next'
import PersonBadges from '~/components/person_badges.vue'
import ActionMenu from '~/components/action_menu.vue'
import Card from '~/components/ui/card.vue'
import DropdownMenuItem from '~/components/ui/dropdown-menu/dropdown_menu_item.vue'
import PersonAvatar from '~/components/person_avatar.vue'
import AdminAction from '~/components/admin_action.vue'
import Status from '~/components/ui/status.vue'
import ManagerList from '~/components/manager_list.vue'
import AdminLayout from '~/layouts/admin_layout.vue'
import type {
  AdminPage,
  ManagerChoice,
  ManagerEntry,
  AvatarLabels,
  PersonAppearance,
} from '~/types'

const props = defineProps<
  AdminPage & {
    updateUrl: string
    linkUrl: string
    deleteUrl: string | null
    rightsUrl: string | null
    kind: 'invitation' | 'recovery'
    pending: string | null
    isAdmin: boolean
    badges: string[]
    managerWarning: string | null
    managers: ManagerEntry[]
    managerChoices: ManagerChoice[]
    managerStoreUrl: string
    managerLabels: Record<string, string>
    person: PersonAppearance
    avatarLabels: AvatarLabels
    groupChoices: Array<{ id: string; name: string }>
    groupStoreUrl: string
    groups: Array<{ name: string; href: string }>
  }
>()
const managerStatus = ref('')
const groupStatus = ref('')
function menuTrigger(id: string) {
  return document.getElementById(id)
}

const rename = ref<InstanceType<typeof AdminAction>>()
const rights = ref<InstanceType<typeof AdminAction>>()
const remove = ref<InstanceType<typeof AdminAction>>()
const linkStatus = ref('')
</script>

<template>
  <AdminLayout :page="props" back="people" :identity-class="`avatar-${person.color}`">
    <template #avatar><PersonAvatar v-bind="person" /></template>
    <template #actions>
      <ActionMenu v-slot="{ triggerId }" :label="labels.actions!">
        <DropdownMenuItem @select="rename?.open(menuTrigger(triggerId))">
          <Pencil aria-hidden="true" />{{ labels.edit_person }}
        </DropdownMenuItem>
        <DropdownMenuItem v-if="rightsUrl" @select="rights?.open(menuTrigger(triggerId))">
          <ShieldOff v-if="isAdmin" aria-hidden="true" />
          <ShieldCheck v-else aria-hidden="true" />
          {{ labels[isAdmin ? 'remove_admin' : 'make_admin'] }}
        </DropdownMenuItem>
        <DropdownMenuItem
          v-if="deleteUrl"
          destructive
          @select="remove?.open(menuTrigger(triggerId))"
        >
          <Trash2 aria-hidden="true" />{{ labels.delete_person }}
        </DropdownMenuItem>
      </ActionMenu>
    </template>
    <template #badges>
      <PersonBadges v-if="badges.length" :badges="badges" :labels="labels" />
    </template>
    <p v-if="managerWarning" class="account-notice">
      <TriangleAlert aria-hidden="true" />
      <span>{{ managerWarning }}</span>
    </p>
    <section class="device-fields" aria-labelledby="person-access">
      <h2 id="person-access" tabindex="-1">{{ labels.access }}</h2>
      <Card class="empty-card access-card">
        <p v-if="pending">
          <strong>{{
            labels[kind === 'invitation' ? 'pending_invitation' : 'pending_recovery']
          }}</strong>
          <br />{{ pending }}
        </p>
        <p v-else>{{ labels[kind === 'invitation' ? 'no_account' : 'has_account'] }}</p>
        <AdminAction
          :button-label="pending ? labels.replace_link : undefined"
          :icon="Link2"
          :title="labels[kind === 'invitation' ? 'invite' : 'recover']!"
          :labels="labels"
          method="POST"
          :url="linkUrl"
          :link-kind="kind"
          :help="kind === 'recovery' ? labels.recover_help : undefined"
          :primary="!pending"
        />
        <AdminAction
          v-if="pending"
          :title="labels.cancel_link!"
          :labels="labels"
          method="DELETE"
          :url="linkUrl"
          :help="labels.cancel_link_help"
          quiet
          focus-target="person-access"
          :announce="(message) => (linkStatus = message)"
        />
        <Status v-model="linkStatus" />
      </Card>
    </section>
    <section class="device-fields" aria-labelledby="admin-managers">
      <div class="section-header">
        <h2 id="admin-managers" tabindex="-1">{{ managerLabels.title }}</h2>
        <AdminAction
          v-if="managerChoices.length"
          :title="managerLabels.add!"
          :icon="Plus"
          :button-label="labels.add"
          :short-submit-label="labels.add"
          :aria-label="managerLabels.add"
          :labels="labels"
          method="POST"
          :url="managerStoreUrl"
          quiet
          choice-field="personIds"
          :choices="managerChoices"
          :help="managerLabels.admin_capabilities"
          focus-target="admin-managers"
          :announce="(message) => (managerStatus = message)"
        />
      </div>
      <Status v-model="managerStatus" :role="undefined" aria-live="polite" />
      <ManagerList
        :people="managers"
        :action-label="labels.remove!"
        :labels="labels"
        :empty="managerLabels.empty!"
        :help="managerLabels.remove_help!"
        focus-target="admin-managers"
        :announce="(message) => (managerStatus = message)"
      />
      <p v-if="!managerChoices.length">{{ managerLabels.no_choices }}</p>
    </section>
    <section class="device-fields" aria-labelledby="person-groups">
      <div class="section-header">
        <h2 id="person-groups" tabindex="-1">{{ labels.groups }}</h2>
        <AdminAction
          v-if="groupChoices.length"
          :title="labels.add_groups!"
          :icon="Plus"
          :button-label="labels.add"
          :aria-label="labels.add_groups"
          :labels="labels"
          :url="groupStoreUrl"
          :choices="groupChoices"
          method="POST"
          choice-field="groupIds"
          focus-target="person-groups"
          :announce="(message) => (groupStatus = message)"
          quiet
        />
      </div>
      <Status v-model="groupStatus" />
      <Card v-if="!groups.length" class="empty-card">{{ labels.empty_groups }}</Card>
      <Card v-else as="ul" class="admin-list">
        <li v-for="group in groups" :key="group.href" class="admin-row">
          <Link :href="group.href" class="admin-row-link">
            <UsersRound class="row-icon" aria-hidden="true" />
            <bdi>{{ group.name }}</bdi>
            <ChevronRight class="row-arrow" aria-hidden="true" />
          </Link>
        </li>
      </Card>
    </section>
    <AdminAction
      ref="rename"
      manual
      :title="labels.edit_person!"
      :labels="labels"
      method="PUT"
      :url="updateUrl"
      field="profile"
      :avatar="person"
      :avatar-labels="avatarLabels"
      :submit-label="labels.save"
    />
    <AdminAction
      v-if="rightsUrl"
      ref="rights"
      manual
      :title="labels[isAdmin ? 'remove_admin' : 'make_admin']!"
      :labels="labels"
      method="PUT"
      :url="rightsUrl"
      :admin-right="!isAdmin"
    />
    <AdminAction
      v-if="deleteUrl"
      ref="remove"
      manual
      :title="labels.delete_person!"
      :labels="labels"
      method="DELETE"
      :url="deleteUrl"
      field="exact"
      :help="labels.delete_person_help"
    />
  </AdminLayout>
</template>

<script setup lang="ts">
import { Pencil, Plus, Trash2 } from 'lucide-vue-next'
import Status from '~/components/ui/status.vue'
import { ref } from 'vue'
import { Link } from '@adonisjs/inertia/vue'
import ActionMenu from '~/components/action_menu.vue'
import Card from '~/components/ui/card.vue'
import DropdownMenuItem from '~/components/ui/dropdown-menu/dropdown_menu_item.vue'
import PersonAvatar from '~/components/person_avatar.vue'
import AdminAction from '~/components/admin_action.vue'
import AdminLayout from '~/layouts/admin_layout.vue'
import type { AdminPage, ManagerChoice, PersonAppearance } from '~/types'

const props = defineProps<
  AdminPage & {
    members: Array<
      PersonAppearance & {
        href: string
        removeUrl: string
        removeLabel: string
        removeHelp: string
      }
    >
    candidates: ManagerChoice[]
    addUrl: string
    updateUrl: string
    deleteUrl: string
  }
>()
function menuTrigger(id: string) {
  return document.getElementById(id)
}

const membershipStatus = ref('')
const rename = ref<InstanceType<typeof AdminAction>>()
const remove = ref<InstanceType<typeof AdminAction>>()
</script>

<template>
  <AdminLayout :page="props" back="groups">
    <template #actions>
      <ActionMenu v-slot="{ triggerId }" :label="labels.actions!" framed>
        <DropdownMenuItem @select="rename?.open(menuTrigger(triggerId))">
          <Pencil aria-hidden="true" />{{ labels.rename }}
        </DropdownMenuItem>
        <DropdownMenuItem destructive @select="remove?.open(menuTrigger(triggerId))">
          <Trash2 aria-hidden="true" />{{ labels.delete_group }}
        </DropdownMenuItem>
      </ActionMenu>
    </template>
    <section class="device-fields" aria-labelledby="group-people">
      <div class="section-header">
        <h2 id="group-people" tabindex="-1">{{ labels.people }}</h2>
        <AdminAction
          v-if="candidates.length"
          :title="labels.add_person!"
          :icon="Plus"
          :button-label="labels.add"
          :short-submit-label="labels.add"
          :aria-label="labels.add_person"
          focus-target="group-people"
          :announce="(message) => (membershipStatus = message)"
          :labels="labels"
          method="POST"
          :url="addUrl"
          choice-field="personIds"
          :choices="candidates"
          primary
        />
      </div>
      <Status v-model="membershipStatus" />
      <Card v-if="!members.length" class="empty-card">{{ labels.empty_people }}</Card>
      <Card v-else as="ul" class="admin-list">
        <li
          v-for="member in members"
          :key="member.href"
          class="device-card manager-row device-actions"
        >
          <Link :href="member.href" class="person-reference">
            <PersonAvatar :name="member.name" :color="member.color" :shape="member.shape" />
            <bdi>{{ member.name }}</bdi>
          </Link>
          <AdminAction
            :title="member.removeLabel"
            :button-label="labels.remove"
            :short-submit-label="labels.remove"
            :aria-label="member.removeLabel"
            focus-target="group-people"
            :announce="(message) => (membershipStatus = message)"
            quiet
            :labels="labels"
            method="DELETE"
            :url="member.removeUrl"
            :help="member.removeHelp"
          />
        </li>
      </Card>
    </section>
    <AdminAction
      ref="rename"
      manual
      :title="labels.rename!"
      :labels="labels"
      method="PUT"
      :url="updateUrl"
      field="name"
      :initial="title"
      :submit-label="labels.save"
    />
    <AdminAction
      ref="remove"
      manual
      :title="labels.delete_group!"
      :labels="labels"
      method="DELETE"
      :url="deleteUrl"
      :help="labels.delete_group_help"
    />
  </AdminLayout>
</template>

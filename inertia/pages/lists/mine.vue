<script setup lang="ts">
import { Link } from '@adonisjs/inertia/vue'
import { Head } from '@inertiajs/vue3'
import { Archive, ChevronRight, Plus, TriangleAlert } from 'lucide-vue-next'
import AdminAction from '~/components/admin_action.vue'
import ListPill from '~/components/list_pill.vue'
import PersonTile from '~/components/person_tile.vue'
import Card from '~/components/ui/card.vue'
import Status from '~/components/ui/status.vue'
import { appShell } from '~/composables/app_shell'
import { useFlashStatus } from '~/composables/flash_status'
import type { AvatarColor } from '~/avatar_palette'
import AppLayout from '~/layouts/app_layout.vue'
import type { ListCard, PageShell, PersonLists } from '~/types'

type Creation = {
  title: string
  personId: string
  groups: Array<{ id: string; name: string }>
  selectedGroups: string[]
}

const props = defineProps<
  PageShell & {
    title: string
    color: AvatarColor
    lists: ListCard[]
    creation: Creation
    managed: Array<PersonLists & { warning: string | null; creation: Creation }>
    archived: Array<ListCard & { owner: string | null; ofOwner: string | null }>
    storeUrl: string
    labels: Record<string, string>
  }
>()
const status = useFlashStatus()
</script>

<template>
  <Head :title="`${title} - ${brand}`" />
  <AppLayout class="wide-page" :title="title" v-bind="appShell(props, 'lists')">
    <template #actions>
      <AdminAction
        v-bind="creation"
        field="list"
        method="POST"
        :url="storeUrl"
        :labels="labels"
        :icon="Plus"
        :short-label="labels.create_short"
        :submit-label="labels.create_short"
        :announce="(message) => (status = message)"
        primary
      />
    </template>
    <div class="page-sections">
      <Status v-model="status" />
      <Card v-if="!lists.length" class="empty-card">{{ labels.empty_mine }}</Card>
      <ul v-else class="people-list" :class="`avatar-${color}`">
        <li v-for="list in lists" :key="list.id"><ListPill :list="list" heading="h2" /></li>
      </ul>
      <section v-if="managed.length" class="list-group" aria-labelledby="managed-lists">
        <div class="group-head">
          <h2 id="managed-lists" class="group-title">{{ labels.managed }}</h2>
        </div>
        <ul class="people-list">
          <PersonTile v-for="person in managed" :key="person.id" :person="person">
            <p v-if="person.warning" class="account-notice">
              <TriangleAlert aria-hidden="true" /><span>{{ person.warning }}</span>
            </p>
            <div class="tile-foot">
              <AdminAction
                v-bind="person.creation"
                field="list"
                method="POST"
                :url="storeUrl"
                :labels="labels"
                :icon="Plus"
                :button-label="labels.create"
                :aria-label="person.creation.title"
                :submit-label="labels.create_short"
                :announce="(message) => (status = message)"
                quiet
              />
            </div>
          </PersonTile>
        </ul>
      </section>
      <section v-if="archived.length" class="device-fields" aria-labelledby="archived-lists">
        <h2 id="archived-lists">{{ labels.archived }}</h2>
        <Card as="ul" class="admin-list">
          <li v-for="list in archived" :key="list.id">
            <Link class="admin-row-link" :href="list.href">
              <Archive class="row-icon" aria-hidden="true" />
              <span class="row-label">
                <bdi>{{ list.name }}</bdi>
                <span v-if="list.owner" class="row-description">{{ list.owner }}</span>
              </span>
              <ChevronRight class="row-arrow" aria-hidden="true" />
            </Link>
          </li>
        </Card>
      </section>
    </div>
  </AppLayout>
</template>

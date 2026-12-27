<script setup lang="ts">
import { Head } from '@inertiajs/vue3'
import InstallHelpCard from '~/components/install_help.vue'
import PersonTile from '~/components/person_tile.vue'
import Card from '~/components/ui/card.vue'
import { appShell } from '~/composables/app_shell'
import AppLayout from '~/layouts/app_layout.vue'
import type { InstallHelp, PageShell, PersonLists } from '~/types'

const props = defineProps<
  PageShell & {
    greeting: string
    groups: Array<{ id: string; name: string; owner: string | null; people: PersonLists[] }>
    labels: { no_lists: string; no_groups: string; alone: string }
    installHelp: InstallHelp | null
  }
>()

function rows(people: PersonLists[]) {
  return [
    people.filter((person) => person.lists.length),
    people.filter((person) => !person.lists.length),
  ].filter((row) => row.length)
}
</script>

<template>
  <Head :title="`${homeLabel} - ${brand}`" />
  <AppLayout class="wide-page" :title="greeting" v-bind="appShell(props, 'home')">
    <template #back>
      <span class="brand-mark mobile-brand" aria-hidden="true">{{ brandInitial }}</span>
    </template>
    <div class="page-sections">
      <InstallHelpCard v-if="installHelp" :help="installHelp" />
      <Card v-if="!groups.length" class="empty-card">{{ labels.no_groups }}</Card>
      <section
        v-for="(group, index) in groups"
        :key="`${index}-${group.id}`"
        class="list-group"
        :aria-labelledby="`group-${index}`"
      >
        <div class="group-head">
          <p v-if="group.owner" class="group-kicker">{{ group.owner }}</p>
          <h2 :id="`group-${index}`" class="group-title">
            <bdi>{{ group.name }}</bdi>
          </h2>
        </div>
        <Card v-if="!group.people.length" class="empty-card">{{ labels.alone }}</Card>
        <ul v-for="(row, position) in rows(group.people)" :key="position" class="people-list">
          <PersonTile
            v-for="member in row"
            :key="member.id"
            :person="member"
            :empty-note="labels.no_lists"
          />
        </ul>
      </section>
    </div>
  </AppLayout>
</template>

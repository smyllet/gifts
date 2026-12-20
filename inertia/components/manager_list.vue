<script setup lang="ts">
import AdminAction from '~/components/admin_action.vue'
import Card from '~/components/ui/card.vue'
import type { ManagerEntry } from '~/types'

defineProps<{
  people: ManagerEntry[]
  labels: Record<string, string>
  empty: string
  actionLabel: string
  help: string
  focusTarget: string
  announce: (message: string) => void
}>()
</script>

<template>
  <Card v-if="!people.length" class="empty-card">{{ empty }}</Card>
  <Card v-else as="ul" class="admin-list">
    <li v-for="person in people" :key="person.id" class="device-card manager-row device-actions">
      <bdi>{{ person.name }}</bdi>
      <AdminAction
        :title="person.action"
        :aria-label="person.action"
        :button-label="actionLabel"
        :short-submit-label="actionLabel"
        :labels="labels"
        quiet
        method="DELETE"
        :url="person.deleteUrl"
        :help="help"
        :focus-target="focusTarget"
        :announce="announce"
      />
    </li>
  </Card>
</template>

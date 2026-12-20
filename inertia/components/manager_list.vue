<script setup lang="ts">
import AdminAction from '~/components/admin_action.vue'
import type { ManagerEntry } from '~/types'

defineProps<{
  people: ManagerEntry[]
  labels: Record<string, string>
  empty: string
  help: string
  focusTarget: string
}>()
</script>

<template>
  <p v-if="!people.length">{{ empty }}</p>
  <ul v-else class="device-list">
    <li v-for="person in people" :key="person.id" class="device-card">
      <bdi>{{ person.name }}</bdi>
      <AdminAction
        :title="person.action"
        :labels="labels"
        method="DELETE"
        :url="person.deleteUrl"
        :help="help"
        :focus-target="focusTarget"
      />
    </li>
  </ul>
</template>

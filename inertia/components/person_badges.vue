<script setup lang="ts">
import { ShieldCheck, TriangleAlert } from 'lucide-vue-next'

defineProps<{ badges: string[]; labels: Record<string, string> }>()
</script>

<template>
  <span class="account-badges">
    <span
      v-for="badge in badges"
      :key="badge"
      class="account-badge"
      :class="{ 'account-badge-warning': badge === 'unmanaged' }"
    >
      <TriangleAlert v-if="badge === 'unmanaged'" aria-hidden="true" />
      <ShieldCheck v-else-if="badge === 'admin_badge'" aria-hidden="true" />
      {{ labels[badge] }}
    </span>
  </span>
</template>

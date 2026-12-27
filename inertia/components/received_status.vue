<script setup lang="ts">
import { PackageCheck } from 'lucide-vue-next'

/** The same for every reader. It takes the place of the Reservation, which nothing recalls. */
defineProps<{ label: string }>()
</script>

<template>
  <p class="status-note is-neutral">
    <PackageCheck aria-hidden="true" />
    <span class="status-text">{{ label }}</span>
  </p>
</template>

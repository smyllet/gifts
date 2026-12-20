<script setup lang="ts">
import { Head } from '@inertiajs/vue3'
import GuestLayout from '~/layouts/guest_layout.vue'

defineProps<{ brand: string; brandInitial: string }>()
</script>

<template>
  <Head :title="brand" />
  <GuestLayout :brand="brand" :brand-initial="brandInitial">
    <template #brand
      ><h1>{{ brand }}</h1></template
    >
  </GuestLayout>
</template>

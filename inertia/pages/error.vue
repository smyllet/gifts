<script setup lang="ts">
import { Head } from '@inertiajs/vue3'
import { ArrowLeft } from 'lucide-vue-next'
import GuestLayout from '~/layouts/guest_layout.vue'
import { Button } from '~/components/ui/button'

defineProps<{
  title: string
  brand: string
  brandInitial: string
  homeLabel: string
  homeUrl: string
}>()
</script>

<template>
  <Head :title="`${title} - ${brand}`" />
  <GuestLayout :brand="brand" :brand-initial="brandInitial">
    <h1 class="page-title">{{ title }}</h1>
    <Button as-child
      ><a :href="homeUrl"
        ><ArrowLeft class="mr-2 size-5 shrink-0" aria-hidden="true" />{{ homeLabel }}</a
      ></Button
    >
  </GuestLayout>
</template>

<script setup lang="ts">
import { Head, usePage } from '@inertiajs/vue3'
import GuestLayout from '~/layouts/guest_layout.vue'
import PasskeyButton from '~/components/passkey_button.vue'

defineProps<{
  title: string
  brand: string
  brandInitial: string
  optionsUrl: string
  submitUrl: string
  label: string
  busyLabel: string
  failure: string
  unsupported: string
  copyLabel: string
  copied: string
}>()
</script>

<template>
  <Head :title="`${title} - ${brand}`" />
  <GuestLayout :brand="brand" :brand-initial="brandInitial">
    <template #brand
      ><h1>{{ brand }}</h1></template
    >
    <p v-if="usePage().flash.error" role="alert">{{ usePage().flash.error }}</p>
    <PasskeyButton
      mode="login"
      v-bind="{ optionsUrl, submitUrl, label, busyLabel, failure, unsupported, copyLabel, copied }"
    />
  </GuestLayout>
</template>

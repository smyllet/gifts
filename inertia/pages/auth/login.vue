<script setup lang="ts">
import { Head } from '@inertiajs/vue3'
import GuestLayout from '~/layouts/guest_layout.vue'
import PasskeyButton from '~/components/passkey_button.vue'

defineProps<{
  brand: string
  brandInitial: string
  optionsUrl: string
  submitUrl: string
  label: string
  failure: string
  unsupported: string
  copyLabel: string
  copied: string
}>()
</script>

<template>
  <Head :title="brand" />
  <GuestLayout :brand="brand" :brand-initial="brandInitial">
    <template #brand
      ><h1>{{ brand }}</h1></template
    >
    <PasskeyButton
      mode="login"
      v-bind="{ optionsUrl, submitUrl, label, failure, unsupported, copyLabel, copied }"
    />
  </GuestLayout>
</template>

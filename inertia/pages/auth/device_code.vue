<script setup lang="ts">
import { Head } from '@inertiajs/vue3'
import GuestLayout from '~/layouts/guest_layout.vue'

defineProps<{
  brand: string
  brandInitial: string
  title: string
  instructions: string
  codeLabel: string
  submitLabel: string
  action: string
}>()
</script>

<template>
  <Head :title="`${title} - ${brand}`">
    <meta property="og:title" :content="brand" />
  </Head>
  <GuestLayout :brand="brand" :brand-initial="brandInitial">
    <h1 class="page-title">{{ title }}</h1>
    <p>{{ instructions }}</p>
    <form class="device-fields" method="get" :action="action">
      <label for="device-code">{{ codeLabel }}</label>
      <input
        id="device-code"
        name="code"
        type="text"
        required
        autocapitalize="characters"
        autocomplete="off"
        spellcheck="false"
        maxlength="80"
      />
      <button class="button" type="submit">{{ submitLabel }}</button>
    </form>
  </GuestLayout>
</template>

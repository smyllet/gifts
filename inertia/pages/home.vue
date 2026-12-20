<script setup lang="ts">
import { Form } from '@adonisjs/inertia/vue'
import { Head, usePage } from '@inertiajs/vue3'
import { House, UserRound } from 'lucide-vue-next'
import AppLayout from '~/layouts/app_layout.vue'

defineProps<{
  brand: string
  brandInitial: string
  greeting: string
  homeLabel: string
  homeUrl: string
  meLabel: string
  meUrl: string
  navigationLabel: string
  skipLabel: string
  logoutLabel: string
}>()
</script>

<template>
  <Head :title="`${homeLabel} - ${brand}`" />
  <AppLayout
    class="account-home"
    :title="greeting"
    :navigation-label="navigationLabel"
    :skip-label="skipLabel"
    :items="[
      { href: homeUrl, label: homeLabel, icon: House, current: true },
      { href: meUrl, label: meLabel, icon: UserRound },
    ]"
  >
    <template #back>
      <span class="brand-mark" aria-hidden="true">{{ brandInitial }}</span>
    </template>
    <p v-if="usePage().flash.error" role="alert">{{ usePage().flash.error }}</p>
    <Form route="sessions.destroy">
      <button class="button" type="submit">{{ logoutLabel }}</button>
    </Form>
  </AppLayout>
</template>

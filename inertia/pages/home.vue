<script setup lang="ts">
import { Form } from '@adonisjs/inertia/vue'
import { Head } from '@inertiajs/vue3'
import { House } from 'lucide-vue-next'
import AppLayout from '~/layouts/app_layout.vue'

defineProps<{
  brand: string
  brandInitial: string
  greeting: string
  homeLabel: string
  homeUrl: string
  navigationLabel: string
  skipLabel: string
  logoutLabel: string
}>()
</script>

<template>
  <Head :title="brand" />
  <AppLayout
    class="account-home"
    :title="greeting"
    :navigation-label="navigationLabel"
    :skip-label="skipLabel"
    :items="[{ href: homeUrl, label: homeLabel, icon: House, current: true }]"
  >
    <template #back>
      <span class="brand-mark" aria-hidden="true">{{ brandInitial }}</span>
    </template>
    <Form route="sessions.destroy">
      <button class="button" type="submit">{{ logoutLabel }}</button>
    </Form>
  </AppLayout>
</template>

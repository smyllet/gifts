<script setup lang="ts">
import { Head } from '@inertiajs/vue3'
import { House, UserRound } from 'lucide-vue-next'
import PersonAvatar from '~/components/person_avatar.vue'
import AppLayout from '~/layouts/app_layout.vue'
import type { AdminNavigation, PersonAppearance } from '~/types'

defineProps<{
  brand: string
  brandInitial: string
  greeting: string
  person: PersonAppearance
  intro: string
  homeLabel: string
  homeUrl: string
  meLabel: string
  meUrl: string
  navigationLabel: string
  skipLabel: string
  adminNavigation?: AdminNavigation
}>()
</script>

<template>
  <Head :title="`${homeLabel} - ${brand}`" />
  <AppLayout
    class="account-home"
    :title="greeting"
    :brand="brand"
    :brand-initial="brandInitial"
    :admin-navigation="adminNavigation"
    :navigation-label="navigationLabel"
    :skip-label="skipLabel"
    :items="[
      { href: homeUrl, label: homeLabel, icon: House, current: true },
      { href: meUrl, label: meLabel, icon: UserRound },
    ]"
  >
    <template #back>
      <span class="brand-mark mobile-brand" aria-hidden="true">{{ brandInitial }}</span>
    </template>
    <template #title><PersonAvatar v-bind="person" />{{ greeting }}</template>
    <p class="home-intro">{{ intro }}</p>
  </AppLayout>
</template>

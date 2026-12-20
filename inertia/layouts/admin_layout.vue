<script setup lang="ts">
import { Head, router } from '@inertiajs/vue3'
import { ArrowLeft, House, UserRound } from 'lucide-vue-next'
import { Button } from '~/components/ui/button'
import AppLayout from './app_layout.vue'
import AdminNavigation from './admin_navigation.vue'
import type { AdminPage } from '~/types'

const props = defineProps<{
  page: AdminPage
  back?: 'people' | 'groups'
}>()
function returnToIndex(event: MouseEvent) {
  if (
    !props.back ||
    event.button !== 0 ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  )
    return

  event.preventDefault()
  const href = props.page.adminNavigation[props.back].href
  if (router.restore('admin-index') === href) window.history.back()
  else router.visit(href)
}
</script>

<template>
  <Head :title="`${page.title} - ${page.brand}`" />
  <AppLayout
    :title="page.title"
    :class="{ 'person-detail': back === 'people' }"
    :brand="page.brand"
    :brand-initial="page.brandInitial"
    :admin-navigation="page.adminNavigation"
    :navigation-label="page.navigationLabel"
    :skip-label="page.skipLabel"
    :items="[
      { href: page.homeUrl, label: page.homeLabel, icon: House },
      { href: page.meUrl, label: page.meLabel, icon: UserRound },
    ]"
  >
    <template v-if="back" #back>
      <Button as-child variant="ghost" class="page-back">
        <a :href="page.adminNavigation[back].href" @click="returnToIndex">
          <ArrowLeft aria-hidden="true" />{{ page.adminNavigation[back].label }}
        </a>
      </Button>
    </template>
    <template #actions><slot name="actions" /></template>
    <div class="me-page admin-page">
      <AdminNavigation :navigation="page.adminNavigation" />
      <slot />
    </div>
  </AppLayout>
</template>

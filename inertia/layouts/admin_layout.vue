<script setup lang="ts">
import { Link } from '@adonisjs/inertia/vue'
import { Head, router } from '@inertiajs/vue3'
import { ArrowLeft } from 'lucide-vue-next'
import { Button } from '~/components/ui/button'
import Status from '~/components/ui/status.vue'
import { appShell } from '~/composables/app_shell'
import { useFlashStatus } from '~/composables/flash_status'
import AppLayout from './app_layout.vue'
import AdminNavigation from './admin_navigation.vue'
import type { AdminPage } from '~/types'

const props = defineProps<{
  page: AdminPage
  back?: 'people' | 'groups'
  identityClass?: string
}>()
const status = useFlashStatus()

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
    :mobile-current="page.meUrl"
    :title-in-content="back === 'people'"
    without-bell
    v-bind="appShell(page)"
  >
    <template #back>
      <Button v-if="back" as-child variant="ghost" class="page-back">
        <a :href="page.adminNavigation[back].href" @click="returnToIndex">
          <ArrowLeft aria-hidden="true" />{{ page.adminNavigation[back].label }}
        </a>
      </Button>
      <Button v-else as-child variant="ghost" class="page-back mobile-back" size="icon">
        <Link :href="page.meUrl" :aria-label="page.meLabel"><ArrowLeft aria-hidden="true" /></Link>
      </Button>
    </template>
    <template v-if="back !== 'people'" #actions><slot name="actions" /></template>
    <div class="me-page admin-page">
      <div v-if="back === 'people'" class="account-identity" :class="identityClass">
        <slot name="avatar" />
        <div class="identity-text">
          <h1 class="identity-name">{{ page.title }}</h1>
          <slot name="badges" />
        </div>
        <slot name="actions" />
      </div>
      <AdminNavigation v-if="!back" :navigation="page.adminNavigation" />
      <Status v-model="status" />
      <slot />
    </div>
  </AppLayout>
</template>

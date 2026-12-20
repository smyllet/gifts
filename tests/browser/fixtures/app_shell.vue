<script setup>
import { Head } from '@inertiajs/vue3'
import { Gift, House, List, User } from 'lucide-vue-next'
import AppLayout from '~/layouts/app_layout.vue'

const { labels, navigationLabel, skipLabel } = defineProps({
  labels: { type: Array, required: true },
  navigationLabel: { type: String, required: true },
  skipLabel: { type: String, required: true },
})
const icons = [House, List, Gift, User]
const items = labels.map((label, index) => ({
  href: `/#item-${index}`,
  label,
  icon: icons[index],
  current: index === 0,
}))
</script>

<template>
  <Head :title="labels[0]" />
  <AppLayout
    :title="labels[0]"
    :items="items"
    :navigation-label="navigationLabel"
    :skip-label="skipLabel"
  >
    <p>{{ labels[0] }}</p>
  </AppLayout>
</template>

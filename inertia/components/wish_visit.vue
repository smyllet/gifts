<script setup lang="ts">
import { ExternalLink } from 'lucide-vue-next'
import { Button } from '~/components/ui/button'
import type { WishLink } from '~/types'

defineProps<{ link: WishLink; wishLabels: Record<string, string> }>()
</script>

<template>
  <Button as-child variant="secondary" class="wish-visit">
    <a :href="link.url" target="_blank" rel="noopener noreferrer">
      <ExternalLink aria-hidden="true" />
      <span>{{ wishLabels.visit }} {{ link.domain }}</span>
      <span class="sr-only">{{ wishLabels.new_tab }}</span>
    </a>
  </Button>
</template>

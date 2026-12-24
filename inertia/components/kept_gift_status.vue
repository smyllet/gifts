<script setup lang="ts">
import { Bookmark, CircleCheck, PackageCheck } from 'lucide-vue-next'
import type { KeptGift } from '~/types'

/** Where a gift stands for its giver, who needs no name on their own page. */
defineProps<{ kept: KeptGift }>()
</script>

<template>
  <p class="status-note is-neutral">
    <component
      :is="kept.received ? PackageCheck : kept.gift.reservation?.bought ? CircleCheck : Bookmark"
      aria-hidden="true"
    />
    <span class="status-text">
      <span>{{ kept.state }}</span>
      <span v-if="kept.gift.reservation?.variant" class="status-sub">
        {{ kept.gift.reservation.variant }}
      </span>
    </span>
  </p>
  <p v-if="kept.archived" class="gift-meta">{{ kept.archived }}</p>
  <p v-if="kept.access" class="gift-meta">{{ kept.access }}</p>
</template>

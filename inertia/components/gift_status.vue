<script setup lang="ts">
import { Bookmark, CircleCheck } from 'lucide-vue-next'
import PersonAvatar from '~/components/person_avatar.vue'
import type { GiftState } from '~/types'

defineProps<{ reservation: NonNullable<GiftState['reservation']> }>()
</script>

<template>
  <p class="status-note">
    <PersonAvatar v-bind="reservation.giver" />
    <span class="status-text">
      {{ reservation.label }}
      <span v-if="reservation.variant" class="status-sub">{{ reservation.variant }}</span>
    </span>
    <component :is="reservation.bought ? CircleCheck : Bookmark" aria-hidden="true" />
  </p>
</template>

<script setup lang="ts">
import { Link } from '@adonisjs/inertia/vue'
import { ChevronRight, Gift } from 'lucide-vue-next'
import type { ListCard } from '~/types'

defineProps<{ list: ListCard; heading: 'h2' | 'h4'; of?: string }>()
</script>

<template>
  <Link class="list-pill" :href="list.href">
    <component :is="heading" class="list-pill-title">
      <bdi>{{ list.name }}</bdi>
      <span v-if="of" class="sr-only">&nbsp;{{ of }}</span>
    </component>
    <span class="list-pill-date">
      <span>{{ list.date }}</span>
      <span v-if="list.countdown" class="countdown">{{ list.countdown }}</span>
      <span v-if="list.badge" class="account-badge account-badge-warning">{{ list.badge }}</span>
    </span>
    <span class="list-pill-foot">
      <span v-if="list.photos.length" class="photo-stack" aria-hidden="true">
        <img v-for="photo in list.photos" :key="photo" class="photo-dot" :src="photo" alt="" />
      </span>
      <span v-else class="photo-dot-empty" aria-hidden="true"><Gift /></span>
      <span class="list-pill-count">{{ list.count }}</span>
      <ChevronRight class="list-pill-arrow" aria-hidden="true" />
    </span>
  </Link>
</template>

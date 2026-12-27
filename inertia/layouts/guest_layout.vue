<script setup lang="ts">
import NetworkNotice from '~/components/network_notice.vue'

defineProps<{ brand: string; brandInitial: string }>()
</script>

<template>
  <main class="guest-layout">
    <div class="brand">
      <span class="brand-mark" aria-hidden="true">{{ brandInitial }}</span>
      <slot name="brand">{{ brand }}</slot>
    </div>
    <slot />
    <NetworkNotice />
  </main>
</template>

<script setup lang="ts">
defineProps<{ brand: string; brandInitial: string }>()
</script>

<template>
  <main class="guest-layout">
    <div class="brand">
      <span class="brand-mark" aria-hidden="true">{{ brandInitial }}</span>
      <slot name="brand">{{ brand }}</slot>
    </div>
    <slot />
  </main>
</template>

<script setup lang="ts">
import { Link } from '@adonisjs/inertia/vue'
import type { Component } from 'vue'

defineProps<{
  title: string
  navigationLabel: string
  skipLabel: string
  items: Array<{ href: string; label: string; icon: Component; current?: boolean }>
}>()
</script>

<template>
  <div class="app-layout">
    <a class="skip-link" href="#main-content">{{ skipLabel }}</a>
    <div class="app-content">
      <header class="topbar">
        <slot name="back" />
        <h1 class="page-title">{{ title }}</h1>
        <slot name="actions" />
      </header>
      <main id="main-content" tabindex="-1"><slot /></main>
    </div>
    <nav class="app-navigation" :aria-label="navigationLabel">
      <Link
        v-for="item in items"
        :key="item.href"
        :href="item.href"
        :aria-current="item.current ? 'page' : undefined"
      >
        <component :is="item.icon" aria-hidden="true" />
        {{ item.label }}
      </Link>
    </nav>
  </div>
</template>

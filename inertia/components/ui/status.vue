<script setup lang="ts">
import { watch } from 'vue'

const message = defineModel<string>({ required: true })

watch(
  message,
  (value, _, onCleanup) => {
    if (!value) return
    const timer = setTimeout(() => (message.value = ''), 5000)
    onCleanup(() => clearTimeout(timer))
  },
  { immediate: true }
)
</script>

<template>
  <p class="device-status action-status" role="status" aria-atomic="true">{{ message }}</p>
</template>

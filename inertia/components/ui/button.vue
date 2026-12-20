<script setup lang="ts">
import { Primitive, type PrimitiveProps } from 'reka-ui'

defineProps<PrimitiveProps>()
</script>

<template>
  <Primitive :as="as ?? 'button'" :as-child="asChild" class="button">
    <slot />
  </Primitive>
</template>

<script setup lang="ts">
import { Primitive, type PrimitiveProps } from 'reka-ui'

defineProps<PrimitiveProps>()
</script>

<template>
  <Primitive :as="as" :as-child="asChild" data-slot="card" class="ui-card">
    <slot />
  </Primitive>
</template>

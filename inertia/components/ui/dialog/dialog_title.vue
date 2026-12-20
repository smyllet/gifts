<script setup lang="ts">
import { DialogTitle, type DialogTitleProps } from 'reka-ui'

defineProps<DialogTitleProps>()
</script>

<template>
  <DialogTitle :as="as" :as-child="asChild" data-slot="dialog-title">
    <slot />
  </DialogTitle>
</template>

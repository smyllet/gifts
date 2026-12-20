<script setup lang="ts">
import { DialogRoot, type DialogRootProps } from 'reka-ui'

const props = defineProps<DialogRootProps>()
const open = defineModel<boolean>('open', { required: true })
</script>

<template>
  <DialogRoot v-bind="props" v-model:open="open" data-slot="dialog">
    <slot />
  </DialogRoot>
</template>

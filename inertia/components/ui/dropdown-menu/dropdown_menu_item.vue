<script setup lang="ts">
import { DropdownMenuItem, type DropdownMenuItemProps } from 'reka-ui'

const props = defineProps<DropdownMenuItemProps & { destructive?: boolean }>()
</script>

<template>
  <DropdownMenuItem
    :disabled="props.disabled"
    :text-value="props.textValue"
    data-slot="dropdown-menu-item"
    :data-destructive="props.destructive || undefined"
    class="ui-menu-item"
  >
    <slot />
  </DropdownMenuItem>
</template>

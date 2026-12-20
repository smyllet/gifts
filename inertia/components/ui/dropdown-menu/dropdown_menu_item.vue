<script setup lang="ts">
import { DropdownMenuItem, DropdownMenuSeparator, type DropdownMenuItemProps } from 'reka-ui'

defineOptions({ inheritAttrs: false })

const props = defineProps<DropdownMenuItemProps & { destructive?: boolean }>()
</script>

<template>
  <DropdownMenuSeparator v-if="props.destructive" class="ui-menu-separator" />
  <DropdownMenuItem
    v-bind="$attrs"
    :disabled="props.disabled"
    :text-value="props.textValue"
    data-slot="dropdown-menu-item"
    :data-destructive="props.destructive || undefined"
    class="ui-menu-item"
  >
    <slot />
  </DropdownMenuItem>
</template>

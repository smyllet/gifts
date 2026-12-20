<script setup lang="ts">
import {
  DropdownMenuContent,
  DropdownMenuPortal,
  useForwardPropsEmits,
  type DropdownMenuContentEmits,
  type DropdownMenuContentProps,
} from 'reka-ui'

defineOptions({ inheritAttrs: false })
const props = withDefaults(defineProps<DropdownMenuContentProps>(), { sideOffset: 6 })
const emits = defineEmits<DropdownMenuContentEmits>()
const forwarded = useForwardPropsEmits(props, emits)
</script>

<template>
  <DropdownMenuPortal>
    <DropdownMenuContent
      v-bind="{ ...$attrs, ...forwarded }"
      data-slot="dropdown-menu-content"
      class="ui-menu"
    >
      <slot />
    </DropdownMenuContent>
  </DropdownMenuPortal>
</template>

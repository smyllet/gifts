<script setup lang="ts">
import { Ellipsis } from 'lucide-vue-next'
import { useId } from 'vue'
import { Button } from '~/components/ui/button'
import DropdownMenu from '~/components/ui/dropdown-menu/dropdown_menu.vue'
import DropdownMenuTrigger from '~/components/ui/dropdown-menu/dropdown_menu_trigger.vue'
import DropdownMenuContent from '~/components/ui/dropdown-menu/dropdown_menu_content.vue'

defineProps<{ label: string; framed?: boolean }>()
const triggerId = useId()
</script>

<template>
  <DropdownMenu :modal="false">
    <DropdownMenuTrigger as-child>
      <Button
        :id="triggerId"
        type="button"
        :variant="framed ? 'secondary' : 'ghost'"
        class="action-menu-trigger"
        size="icon"
        :aria-label="label"
      >
        <Ellipsis aria-hidden="true" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end">
      <slot :trigger-id="triggerId" />
    </DropdownMenuContent>
  </DropdownMenu>
</template>

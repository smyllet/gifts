<script setup lang="ts">
import { Ellipsis } from 'lucide-vue-next'
import { useId } from 'vue'
import { Button } from '~/components/ui/button'
import DropdownMenu from '~/components/ui/dropdown-menu/dropdown_menu.vue'
import DropdownMenuTrigger from '~/components/ui/dropdown-menu/dropdown_menu_trigger.vue'
import DropdownMenuContent from '~/components/ui/dropdown-menu/dropdown_menu_content.vue'

defineProps<{ label: string; framed?: boolean }>()
const triggerId = useId()
let openedWithKeyboard = false

function rememberOpeningKey(event: KeyboardEvent) {
  if (['Enter', ' ', 'ArrowDown'].includes(event.key)) openedWithKeyboard = true
}

function focusFirstAction(event: Event) {
  if (!openedWithKeyboard || !(event.target instanceof HTMLElement)) return
  openedWithKeyboard = false
  // Reka determines input modality again at entry focus, after the menu has mounted.
  // Use the trigger's input so pointer movement cannot undo a keyboard opening.
  const first = event.target.querySelector<HTMLElement>('[role="menuitem"]:not([data-disabled])')
  if (!first) return
  event.preventDefault()
  first.focus({ preventScroll: true })
}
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
        @keydown.capture="rememberOpeningKey"
        @pointerdown.capture="openedWithKeyboard = false"
      >
        <Ellipsis aria-hidden="true" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" @open-auto-focus="focusFirstAction">
      <slot :trigger-id="triggerId" />
    </DropdownMenuContent>
  </DropdownMenu>
</template>

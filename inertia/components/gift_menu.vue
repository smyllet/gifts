<script setup lang="ts">
import { CircleX, List, Undo2 } from 'lucide-vue-next'
import { DropdownMenuSeparator } from 'reka-ui'
import ActionMenu from '~/components/action_menu.vue'
import DropdownMenuItem from '~/components/ui/dropdown-menu/dropdown_menu_item.vue'
import type { GiftAction, GiftState } from '~/types'

/** The actions of the giver on a Wish or a Surprise, then those of its page in the slot. */
defineProps<{
  label: string
  /** The slot holds actions. */
  more: boolean
  gift?: GiftState
  giftLabels?: Record<string, string>
  framed?: boolean
}>()
const emit = defineEmits<{ gift: [action: GiftAction, trigger: HTMLElement | null] }>()

function trigger(id: string) {
  return document.getElementById(id)
}
</script>

<template>
  <ActionMenu v-if="more || gift?.change" v-slot="{ triggerId }" :label="label" :framed="framed">
    <template v-if="gift?.change">
      <DropdownMenuItem
        v-if="gift.change.buy && gift.reservation?.bought"
        @select="emit('gift', 'unbuy', trigger(triggerId))"
      >
        <Undo2 aria-hidden="true" />{{ giftLabels?.unbuy }}
      </DropdownMenuItem>
      <DropdownMenuItem
        v-if="gift.change.variants && gift.variants.length"
        @select="emit('gift', 'variant', trigger(triggerId))"
      >
        <List aria-hidden="true" />{{ giftLabels?.change_variant }}
      </DropdownMenuItem>
      <DropdownMenuItem @select="emit('gift', 'release', trigger(triggerId))">
        <CircleX aria-hidden="true" />{{ gift.change.release.text }}
      </DropdownMenuItem>
      <DropdownMenuSeparator v-if="more" class="ui-menu-separator" />
    </template>
    <slot :trigger="() => trigger(triggerId)" />
  </ActionMenu>
</template>

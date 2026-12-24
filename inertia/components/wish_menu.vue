<script setup lang="ts">
import { CircleX, Heart, List, Pencil, Trash2, Undo2 } from 'lucide-vue-next'
import { DropdownMenuSeparator } from 'reka-ui'
import ActionMenu from '~/components/action_menu.vue'
import DropdownMenuItem from '~/components/ui/dropdown-menu/dropdown_menu_item.vue'
import type { GiftAction, GiftState, WishEdit } from '~/types'

/** The actions on a Wish: those of its giver, then those of the Managers of the Recipient. */
defineProps<{
  edit: WishEdit | null
  wishLabels: Record<string, string>
  gift?: GiftState
  giftLabels?: Record<string, string>
  framed?: boolean
}>()
const emit = defineEmits<{
  edit: [trigger: HTMLElement | null]
  favorite: []
  remove: [trigger: HTMLElement | null]
  gift: [action: GiftAction, trigger: HTMLElement | null]
}>()

function trigger(id: string) {
  return document.getElementById(id)
}
</script>

<template>
  <ActionMenu
    v-if="edit || gift?.change"
    v-slot="{ triggerId }"
    :label="edit?.actionsLabel ?? gift!.actionsLabel"
    :framed="framed"
  >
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
      <DropdownMenuSeparator v-if="edit" class="ui-menu-separator" />
    </template>
    <template v-if="edit">
      <DropdownMenuItem @select="emit('edit', trigger(triggerId))">
        <Pencil aria-hidden="true" />{{ wishLabels.edit }}
      </DropdownMenuItem>
      <DropdownMenuItem @select="emit('favorite')">
        <Heart aria-hidden="true" />{{
          edit.values.isFavorite ? wishLabels.favorite_remove : wishLabels.favorite_add
        }}
      </DropdownMenuItem>
      <DropdownMenuItem destructive @select="emit('remove', trigger(triggerId))">
        <Trash2 aria-hidden="true" />{{ wishLabels.remove }}
      </DropdownMenuItem>
    </template>
  </ActionMenu>
</template>

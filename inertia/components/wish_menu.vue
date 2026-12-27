<script setup lang="ts">
import { Heart, PackageCheck, Pencil, Trash2 } from 'lucide-vue-next'
import GiftMenu from '~/components/gift_menu.vue'
import DropdownMenuItem from '~/components/ui/dropdown-menu/dropdown_menu_item.vue'
import type { GiftAction, GiftState, WishEdit } from '~/types'

/** The actions on a Wish: those of its giver, then those of the Managers of the Recipient. */
defineProps<{
  edit: WishEdit | null
  received: boolean
  wishLabels: Record<string, string>
  gift?: GiftState
  giftLabels?: Record<string, string>
  framed?: boolean
}>()
const emit = defineEmits<{
  edit: [trigger: HTMLElement | null]
  favorite: []
  received: []
  remove: [trigger: HTMLElement | null]
  gift: [action: GiftAction, trigger: HTMLElement | null]
}>()
</script>

<template>
  <GiftMenu
    v-slot="{ trigger }"
    :label="edit?.actionsLabel ?? gift?.actionsLabel ?? ''"
    :more="Boolean(edit)"
    :gift="gift"
    :gift-labels="giftLabels"
    :framed="framed"
    @gift="(action, opener) => emit('gift', action, opener)"
  >
    <template v-if="edit">
      <DropdownMenuItem @select="emit('edit', trigger())">
        <Pencil aria-hidden="true" />{{ wishLabels.edit }}
      </DropdownMenuItem>
      <DropdownMenuItem @select="emit('favorite')">
        <Heart aria-hidden="true" />{{
          edit.values.isFavorite ? wishLabels.favorite_remove : wishLabels.favorite_add
        }}
      </DropdownMenuItem>
      <DropdownMenuItem @select="emit('received')">
        <PackageCheck aria-hidden="true" />{{
          received ? wishLabels.received_remove : wishLabels.received_add
        }}
      </DropdownMenuItem>
      <DropdownMenuItem destructive @select="emit('remove', trigger())">
        <Trash2 aria-hidden="true" />{{ wishLabels.remove }}
      </DropdownMenuItem>
    </template>
  </GiftMenu>
</template>

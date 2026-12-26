<script setup lang="ts">
import { Pencil, Trash2 } from 'lucide-vue-next'
import GiftMenu from '~/components/gift_menu.vue'
import DropdownMenuItem from '~/components/ui/dropdown-menu/dropdown_menu_item.vue'
import type { GiftAction, GiftState, SurpriseEdit, SurpriseRemoval } from '~/types'

/** The actions on a Surprise: those of its giver, then those of its author. */
defineProps<{
  gift: GiftState
  edit: SurpriseEdit | null
  removal: SurpriseRemoval | null
  labels: Record<string, string>
  giftLabels: Record<string, string>
  framed?: boolean
}>()
const emit = defineEmits<{
  edit: [trigger: HTMLElement | null]
  remove: [trigger: HTMLElement | null]
  gift: [action: GiftAction, trigger: HTMLElement | null]
}>()
</script>

<template>
  <GiftMenu
    v-slot="{ trigger }"
    :label="gift.actionsLabel"
    :more="Boolean(edit || removal)"
    :gift="gift"
    :gift-labels="giftLabels"
    :framed="framed"
    @gift="(action, opener) => emit('gift', action, opener)"
  >
    <DropdownMenuItem v-if="edit" @select="emit('edit', trigger())">
      <Pencil aria-hidden="true" />{{ labels.edit }}
    </DropdownMenuItem>
    <DropdownMenuItem v-if="removal" destructive @select="emit('remove', trigger())">
      <Trash2 aria-hidden="true" />{{ labels.remove }}
    </DropdownMenuItem>
  </GiftMenu>
</template>

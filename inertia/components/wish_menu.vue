<script setup lang="ts">
import { Heart, Pencil, Trash2 } from 'lucide-vue-next'
import ActionMenu from '~/components/action_menu.vue'
import DropdownMenuItem from '~/components/ui/dropdown-menu/dropdown_menu_item.vue'
import type { WishEdit } from '~/types'

defineProps<{ edit: WishEdit; wishLabels: Record<string, string>; framed?: boolean }>()
const emit = defineEmits<{
  edit: [trigger: HTMLElement | null]
  favorite: []
  remove: [trigger: HTMLElement | null]
}>()

function trigger(id: string) {
  return document.getElementById(id)
}
</script>

<template>
  <ActionMenu v-slot="{ triggerId }" :label="edit.actionsLabel" :framed="framed">
    <DropdownMenuItem @select="emit('edit', trigger(triggerId))">
      <Pencil aria-hidden="true" />{{ wishLabels.edit }}
    </DropdownMenuItem>
    <DropdownMenuItem @select="emit('favorite')">
      <Heart aria-hidden="true" />{{
        edit.values.isFavorite ? wishLabels.favorite_remove : wishLabels.favorite_add
      }}
    </DropdownMenuItem>
    <div class="ui-menu-separator" role="separator" />
    <DropdownMenuItem destructive @select="emit('remove', trigger(triggerId))">
      <Trash2 aria-hidden="true" />{{ wishLabels.remove }}
    </DropdownMenuItem>
  </ActionMenu>
</template>

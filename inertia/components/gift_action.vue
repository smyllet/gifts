<script setup lang="ts">
import { Gift } from 'lucide-vue-next'
import { computed } from 'vue'
import { Button } from '~/components/ui/button'
import type { GiftAction, GiftState } from '~/types'

/** The main action on a Wish: reserve it, then note that it is bought. */
const props = defineProps<{
  gift: GiftState
  labels: Record<string, string>
  busy: boolean
  busyLabel: string
  primary?: boolean
}>()
const emit = defineEmits<{ act: [action: GiftAction, trigger: HTMLElement] }>()

const action = computed(() => {
  const { give, change, reservation } = props.gift
  if (give) return { name: 'give' as const, text: props.labels.give, label: give.label }
  if (change && !reservation?.bought)
    return { name: 'buy' as const, text: props.labels.buy, label: change.buyLabel }
  return null
})

/** The second click of a double click would land on the next action. */
function act(event: MouseEvent) {
  if (!props.busy && action.value && event.detail < 2)
    emit('act', action.value.name, event.currentTarget as HTMLElement)
}
</script>

<template>
  <Button
    v-if="action || busy"
    type="button"
    :variant="primary || action?.name !== 'give' ? 'default' : 'soft'"
    :aria-label="busy ? undefined : action!.label"
    :aria-busy="busy"
    :aria-disabled="busy"
    @click="act"
  >
    <template v-if="busy">{{ busyLabel }}</template>
    <template v-else>
      <Gift v-if="primary && action!.name === 'give'" aria-hidden="true" />{{ action!.text }}
    </template>
  </Button>
</template>

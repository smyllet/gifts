<script setup lang="ts">
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-vue-next'
import { nextTick, ref } from 'vue'
import Panel from '~/components/panel.vue'
import { Button } from '~/components/ui/button'
import type { WishCard } from '~/types'

const props = defineProps<{
  labels: Record<string, string>
  wishLabels: Record<string, string>
  wishes: WishCard[]
  url: string
  announce: (message: string) => void
}>()

const panel = ref<InstanceType<typeof Panel>>()
const list = ref<HTMLOListElement>()
const order = ref<Array<{ id: string; title: string }>>([])
const held = ref<string>()
const moved = ref('')

function open(trigger: HTMLElement | null) {
  order.value = props.wishes.map(({ id, title }) => ({ id, title }))
  held.value = undefined
  moved.value = ''
  return panel.value?.open(trigger)
}

function place(from: number, to: number) {
  const [wish] = order.value.splice(from, 1)
  order.value.splice(to, 0, wish!)
  moved.value = `${wish!.title}, ${props.wishLabels.order_position} ${to + 1}`
}

async function move(from: number, step: 1 | -1) {
  const to = from + step
  place(from, to)
  await nextTick()
  const [up, down] = list.value!.children[to]!.querySelectorAll('button')
  const [same, other] = step === 1 ? [down, up] : [up, down]
  ;(same!.disabled ? other : same)!.focus()
}

/** A finger scrolls the panel everywhere but on the handle; a mouse takes the whole line. */
function take(event: PointerEvent, id: string) {
  const target = event.target as Element
  if (event.button || target.closest('button')) return
  if (event.pointerType !== 'mouse' && !target.closest('.order-handle')) return
  event.preventDefault()
  // The list keeps the pointer: a line that moves in the page would lose it.
  list.value!.setPointerCapture(event.pointerId)
  held.value = id
}

function drag({ clientY }: PointerEvent) {
  if (!held.value) return
  const from = order.value.findIndex(({ id }) => id === held.value)
  const lines = [...list.value!.children].map((line) => line.getBoundingClientRect())
  const middle = ({ top, height }: DOMRect) => top + height / 2
  let to = from
  while (to > 0 && clientY < middle(lines[to - 1]!)) to--
  while (to < lines.length - 1 && clientY > middle(lines[to + 1]!)) to++
  if (to !== from) place(from, to)
  const dialog = list.value!.closest('dialog')!
  const { top, bottom } = dialog.getBoundingClientRect()
  if (clientY < top + 48) dialog.scrollBy(0, -12)
  if (clientY > bottom - 48) dialog.scrollBy(0, 12)
}

function request() {
  return {
    method: 'PUT' as const,
    url: props.url,
    body: { wishIds: order.value.map(({ id }) => id) },
  }
}

defineExpose({ open })
</script>

<template>
  <Panel
    ref="panel"
    :title="wishLabels.order!"
    :submit-label="wishLabels.save!"
    :labels="labels"
    :announce="announce"
    :request="request"
  >
    <template #help>
      <p class="list-form-help">{{ wishLabels.order_help }}</p>
    </template>
    <template #default="{ busy }">
      <p class="sr-only" role="status">{{ moved }}</p>
      <ol
        ref="list"
        class="order"
        @pointermove="drag"
        @pointerup="held = undefined"
        @pointercancel="held = undefined"
        @lostpointercapture="held = undefined"
      >
        <li
          v-for="(wish, index) in order"
          :key="wish.id"
          :data-held="wish.id === held || undefined"
          @pointerdown="!busy && take($event, wish.id)"
        >
          <span class="order-handle" aria-hidden="true"><GripVertical /></span>
          <bdi class="order-title">{{ wish.title }}</bdi>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            :disabled="busy || index === 0"
            :aria-label="`${wishLabels.move_up} ${wish.title}`"
            @click="move(index, -1)"
          >
            <ArrowUp aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            :disabled="busy || index === order.length - 1"
            :aria-label="`${wishLabels.move_down} ${wish.title}`"
            @click="move(index, 1)"
          >
            <ArrowDown aria-hidden="true" />
          </Button>
        </li>
      </ol>
    </template>
  </Panel>
</template>

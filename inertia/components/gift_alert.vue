<script setup lang="ts">
import { Pencil, TriangleAlert } from 'lucide-vue-next'
import { computed } from 'vue'
import { Button } from '~/components/ui/button'
import type { GiftAction, GiftAlert, GiftState, KeptGiftTexts } from '~/types'

/** What became of a gift since its giver last looked, and what they can answer. */
const props = defineProps<{
  alert: GiftAlert
  gift: GiftState
  /** An answer is on its way: `acknowledging` is this one. */
  busy: boolean
  acknowledging: boolean
  busyLabel: string
  labels: Record<string, string>
  giftLabels: KeptGiftTexts['labels']
}>()
const emit = defineEmits<{
  acknowledge: [body: NonNullable<GiftAlert['acknowledge']>['body'], trigger: HTMLElement]
  act: [action: GiftAction, trigger: HTMLElement]
}>()

/** Another Variant can take the place of the lost one. */
const choosable = computed(
  () =>
    props.alert.kind === 'variant' && props.gift.change?.variants && props.gift.variants.length > 0
)

/** The second click of a double click would land on what the page shows next. */
function once(event: MouseEvent, answer: (trigger: HTMLElement) => void) {
  if (!props.busy && event.detail < 2) answer(event.currentTarget as HTMLElement)
}
</script>

<template>
  <div class="gift-alert">
    <p class="gift-alert-title">
      <component :is="alert.kind === 'changed' ? Pencil : TriangleAlert" aria-hidden="true" />
      <span>{{ alert.title }}</span>
    </p>
    <p v-if="alert.help">{{ alert.help }}</p>
    <dl v-if="alert.changes.length" class="diff-list">
      <div v-for="(change, index) in alert.changes" :key="index" class="diff-row">
        <dt>{{ change.label }}</dt>
        <dd>
          <span class="sr-only">{{ labels.before }}</span>
          <del>
            <template v-if="change.before.text || !change.before.image">
              {{ change.before.text ?? labels.nothing }}
            </template>
            <img v-if="change.before.image" :src="change.before.image" :alt="change.label" />
          </del>
          <span class="diff-arrow" aria-hidden="true">→</span>
          <span class="sr-only">{{ labels.after }}</span>
          <ins>
            <template v-if="change.after.text || !change.after.image">
              {{ change.after.text ?? labels.nothing }}
            </template>
            <img v-if="change.after.image" :src="change.after.image" :alt="change.label" />
          </ins>
        </dd>
      </div>
    </dl>
    <div v-if="alert.acknowledge || choosable" class="btn-pair">
      <Button
        v-if="choosable"
        type="button"
        variant="secondary"
        :aria-disabled="busy"
        @click="once($event, (trigger) => emit('act', 'variant', trigger))"
      >
        {{ giftLabels.change_variant }}
      </Button>
      <Button
        v-if="alert.acknowledge"
        type="button"
        variant="secondary"
        :aria-busy="busy && acknowledging"
        :aria-disabled="busy"
        @click="once($event, (trigger) => emit('acknowledge', alert.acknowledge!.body, trigger))"
      >
        {{ busy && acknowledging ? busyLabel : alert.acknowledge.text }}
      </Button>
      <Button
        v-if="alert.kind === 'withdrawn' && gift.change"
        type="button"
        variant="secondary"
        :aria-disabled="busy"
        @click="once($event, (trigger) => emit('act', 'release', trigger))"
      >
        {{ gift.change.release.text }}
      </Button>
    </div>
  </div>
</template>

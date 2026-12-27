<script setup lang="ts">
import { WandSparkles } from 'lucide-vue-next'
import { computed, inject, onUnmounted, ref, useId, watch } from 'vue'
import { Button } from '~/components/ui/button'
import { failureText, jsonRequest } from '~/composables/json_request'
import { panelFailure } from '~/composables/panel_failure'
import type { FoundFields } from '~/types'

/** Offers to fill the form from its link. Waiting for the answer never holds the form. */
const props = defineProps<{
  url: string
  link: string
  labels: Record<string, string>
  of?: string
  disabled?: boolean
  /** Whether a field took something. */
  fill: (found: FoundFields) => boolean
}>()

const id = useId()
const { failure } = inject(panelFailure)!
const error = computed(() => (failure.value?.of === id ? failure.value.text : ''))
const status = ref('')
const reading = ref<AbortController | null>(null)

function stop() {
  reading.value?.abort()
  reading.value = null
  status.value = ''
}
onUnmounted(stop)
// An answer that comes later is about another link, or about a form already sent.
watch(
  () => props.link,
  () => {
    stop()
    say('')
  }
)
watch(() => props.disabled, stop)

function say(text: string) {
  if (text) failure.value = { of: id, text }
  else if (error.value) failure.value = null
}

async function read() {
  if (reading.value) return
  const current = new AbortController()
  reading.value = current
  status.value = props.labels.fill_busy!
  say('')
  try {
    const response = await jsonRequest('POST', props.url, { url: props.link }, current.signal)
    if (response.redirected) return window.location.assign(response.url)
    const result = await response.json()
    if (current.signal.aborted) return
    stop()
    if (response.ok) status.value = props.labels[props.fill(result) ? 'fill_done' : 'fill_nothing']!
    else say(result.message ?? result.errors?.[0]?.message ?? props.labels.fill_unreadable)
  } catch (reason) {
    if (current.signal.aborted) return
    stop()
    say(failureText(reason, props.labels.fill_unreadable!))
  }
}
</script>

<template>
  <!-- Hidden as a whole: empty, it would still take a gap of the form. -->
  <div class="link-fill" :hidden="!link.trim()">
    <Button
      type="button"
      variant="secondary"
      :disabled="disabled"
      :aria-disabled="reading ? true : undefined"
      :aria-describedby="error ? `${id}-error` : undefined"
      @click="read"
    >
      <WandSparkles aria-hidden="true" />{{ labels.fill
      }}<span v-if="of" class="sr-only"> ({{ of }})</span>
    </Button>
    <p class="photo-status" role="status">{{ status }}</p>
    <p :id="`${id}-error`" class="field-error" role="alert">{{ error }}</p>
  </div>
</template>

<script setup lang="ts">
import { WandSparkles } from 'lucide-vue-next'
import { computed, inject, onUnmounted, ref, useId, watch } from 'vue'
import { Button } from '~/components/ui/button'
import { fillReport } from '~/composables/fill_report'
import { failureText, jsonRequest } from '~/composables/json_request'
import { titleOfLink } from '~/composables/link_title'
import { panelFailure } from '~/composables/panel_failure'
import type { FieldName, FoundFields } from '~/types'

/** Offers to fill the form from its link. Waiting for the answer never holds the form. */
const props = defineProps<{
  url: string
  link: string
  labels: Record<string, string>
  of?: string
  disabled?: boolean
  /** What the field for the title is called. */
  title: string
  /** The fields that hold nothing yet. */
  empty: () => FieldName[]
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
    if (response.ok) {
      const before = props.empty()
      props.fill(result)
      status.value = fillReport(before, props.empty(), props.title, props.labels)
    } else if (
      // The page could not be read, whatever the reason.
      response.status === 422 &&
      props.fill({ title: titleOfLink(props.link), price: '', image: null })
    )
      status.value = props.labels.fill_from_link!.replace('{fields}', props.title)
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

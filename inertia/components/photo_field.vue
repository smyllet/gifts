<script setup lang="ts">
import { Camera, Image, X } from 'lucide-vue-next'
import { onUnmounted, ref, useId } from 'vue'
import { Button } from '~/components/ui/button'
import { imageRequest } from '~/composables/json_request'
import type { WishImage } from '~/types'

/** The photo leaves as soon as it is chosen; only its identifier goes with the form. */
const props = defineProps<{
  url: string
  labels: Record<string, string>
  of?: string
  refusal?: string
  disabled?: boolean
}>()
const image = defineModel<WishImage | null>({ required: true })
const emit = defineEmits<{ busy: [change: 1 | -1] }>()

const id = useId()
const input = ref<HTMLInputElement>()
const error = ref('')
let sending: AbortController | null = null

function stop() {
  if (!sending) return
  sending.abort()
  sending = null
  emit('busy', -1)
}
onUnmounted(stop)

async function choose() {
  const file = input.value?.files?.[0]
  if (!file) return
  stop()
  const current = new AbortController()
  sending = current
  emit('busy', 1)
  error.value = ''
  try {
    const response = await imageRequest(props.url, file, current.signal)
    if (response.redirected) return window.location.assign(response.url)
    const result = await response.json()
    if (sending !== current) return
    if (response.ok) image.value = { id: result.id, url: result.url }
    else error.value = result.message ?? props.labels.photo_failure
  } catch {
    if (sending === current) error.value = props.labels.photo_failure!
  } finally {
    // The same file can be chosen again after a failure.
    if (sending === current) {
      if (input.value) input.value.value = ''
      stop()
    }
  }
}

function remove() {
  stop()
  image.value = null
  error.value = ''
  input.value?.focus()
}
</script>

<template>
  <div>
    <div class="photo-field">
      <div class="photo-preview">
        <img v-if="image" :src="image.url" alt="" />
        <Image v-else aria-hidden="true" />
      </div>
      <input
        :id="id"
        ref="input"
        class="sr-only"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        :disabled="disabled"
        :aria-invalid="error || refusal ? true : undefined"
        :aria-describedby="error || refusal ? `${id}-error` : undefined"
        @change="choose"
      />
      <Button as-child variant="secondary">
        <label :for="id">
          <Camera aria-hidden="true" />{{ image ? labels.photo_change : labels.photo_add }}
          <span v-if="of" class="sr-only">({{ of }})</span>
        </label>
      </Button>
      <Button
        v-if="image"
        type="button"
        variant="ghost"
        size="icon"
        :disabled="disabled"
        :aria-label="of ? `${labels.photo_remove} (${of})` : labels.photo_remove"
        @click="remove"
      >
        <X aria-hidden="true" />
      </Button>
    </div>
    <p :id="`${id}-error`" class="field-error" role="alert">{{ error || refusal }}</p>
  </div>
</template>

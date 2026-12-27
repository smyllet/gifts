<script setup lang="ts">
import { Camera, Image } from 'lucide-vue-next'
import { computed, inject, onUnmounted, ref, shallowRef, useId } from 'vue'
import { Button } from '~/components/ui/button'
import { failureText, imageRequest, NetworkError } from '~/composables/json_request'
import { panelFailure } from '~/composables/panel_failure'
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
const { failure, photos } = inject(panelFailure)!
const error = computed(() => (failure.value?.of === id ? failure.value.text : ''))
/** The photo the network cut: it leaves with the form, unless the person gives it up. */
const unsent = shallowRef<File | null>(null)
const waiting = ref(false)
let sending: AbortController | null = null

function stop() {
  if (!sending) return
  sending.abort()
  sending = null
  waiting.value = false
  emit('busy', -1)
}
onUnmounted(() => {
  stop()
  photos.delete(sendAgain)
})

function say(text: string) {
  if (text) failure.value = { of: id, text }
  else if (error.value) failure.value = null
}

async function choose() {
  const file = input.value?.files?.[0]
  if (file) await send(file)
}

async function sendAgain() {
  return !unsent.value || send(unsent.value)
}
photos.add(sendAgain)

/** Whether the photo is now the one of the form. */
async function send(file: File) {
  stop()
  const current = new AbortController()
  sending = current
  waiting.value = true
  emit('busy', 1)
  say('')
  unsent.value = null
  try {
    const response = await imageRequest(props.url, file, current.signal)
    if (response.redirected) {
      window.location.assign(response.url)
      return false
    }
    const result = await response.json()
    if (sending !== current) return false
    if (response.ok) image.value = { id: result.id, url: result.url }
    else say(result.message ?? result.errors?.[0]?.message ?? props.labels.photo_failure)
    return response.ok
  } catch (reason) {
    if (sending !== current) return false
    if (reason instanceof NetworkError) unsent.value = file
    say(failureText(reason, props.labels.photo_failure!))
    return false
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
  // The photo given up had not replaced the former one yet.
  if (unsent.value) unsent.value = null
  else image.value = null
  say('')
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
      <div class="photo-actions">
        <Button as-child variant="secondary">
          <label :for="id">
            <Camera aria-hidden="true" />{{ image ? labels.photo_change : labels.photo_add }}
            <span v-if="of" class="sr-only">({{ of }})</span>
          </label>
        </Button>
        <Button
          v-if="image || unsent"
          type="button"
          variant="ghost"
          :disabled="disabled"
          @click="remove"
        >
          {{ labels.photo_remove }}<span v-if="of" class="sr-only"> ({{ of }})</span>
        </Button>
      </div>
    </div>
    <p class="photo-status" role="status">{{ waiting ? labels.photo_busy : '' }}</p>
    <p :id="`${id}-error`" class="field-error" role="alert">{{ error || refusal }}</p>
  </div>
</template>

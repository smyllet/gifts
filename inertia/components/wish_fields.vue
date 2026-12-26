<script setup lang="ts">
import PhotoField from '~/components/photo_field.vue'
import WishField from '~/components/wish_field.vue'
import type { FieldError, SurpriseValues } from '~/types'

/** The fields a Wish and a Surprise have in common. */
const props = defineProps<{
  wishLabels: Record<string, string>
  imagesUrl: string
  errors: FieldError[]
  busy: boolean
}>()
const typed = defineModel<SurpriseValues>({ required: true })
const emit = defineEmits<{ sending: [change: 1 | -1] }>()

function errorOf(field: string) {
  return props.errors.find((error) => error.field === field)?.message
}
</script>

<template>
  <WishField
    v-model="typed.title"
    :label="wishLabels.title!"
    :error="errorOf('title')"
    :readonly="busy"
    data-first-field
    required
  />
  <PhotoField
    v-model="typed.image"
    :url="imagesUrl"
    :labels="wishLabels"
    :refusal="errorOf('imageId')"
    :disabled="busy"
    @busy="emit('sending', $event)"
  />
  <div class="field-pair">
    <WishField
      v-model="typed.price"
      :label="wishLabels.price_field!"
      :error="errorOf('price')"
      :readonly="busy"
      inputmode="decimal"
      placeholder="49,90"
    />
    <WishField
      v-model="typed.url"
      :label="wishLabels.link!"
      :error="errorOf('url')"
      :readonly="busy"
      inputmode="url"
      autocapitalize="none"
      :placeholder="wishLabels.link_placeholder"
    />
  </div>
  <WishField
    v-model="typed.note"
    :label="wishLabels.note!"
    :error="errorOf('note')"
    :readonly="busy"
    multiline
    rows="3"
  />
</template>

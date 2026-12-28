<script setup lang="ts">
import { Eye, Heart, Plus } from 'lucide-vue-next'
import { computed, nextTick, ref } from 'vue'
import LinkFill from '~/components/link_fill.vue'
import Panel from '~/components/panel.vue'
import PhotoField from '~/components/photo_field.vue'
import { Button } from '~/components/ui/button'
import WishField from '~/components/wish_field.vue'
import WishFields from '~/components/wish_fields.vue'
import { useSendId } from '~/composables/send_id'
import { emptyFields, emptyOnes, fillEmpty, sentFields } from '~/composables/wish_fields'
import type { FieldError, WishEdit, WishValues } from '~/types'

const props = defineProps<{
  labels: Record<string, string>
  wishLabels: Record<string, string>
  warning: string | null
  imagesUrl: string
  previewUrl: string
  storeUrl?: string
  announce: (message: string) => void
}>()

const emptyWish = (): WishValues => ({
  ...emptyFields(),
  title: '',
  note: '',
  isFavorite: false,
  variants: [],
})

const panel = ref<InstanceType<typeof Panel>>()
const rows = ref<HTMLElement>()
const url = ref<string>()
const typed = ref(emptyWish())
const keys = ref<number[]>([])
const errors = ref<FieldError[]>([])
const sending = ref(0)
const opened = ref(0)
const creation = useSendId()
let nextKey = 0

const variantsError = computed(
  () =>
    errors.value.find(({ field }) => /^variants(\.\d+(\.(id|isPreferred))?)?$/.test(field))?.message
)

function errorOf(field: string) {
  return errors.value.find((error) => error.field === field)?.message
}

function reset(values: WishValues) {
  typed.value = {
    ...values,
    variants: values.variants.map((variant) => ({ ...variant })),
  }
  keys.value = values.variants.map(() => nextKey++)
  errors.value = []
  creation.renew()
  // New photo fields: those of the previous opening stop their upload.
  opened.value++
}

function open(trigger: HTMLElement | null, edit?: WishEdit) {
  url.value = edit?.url
  reset(edit?.values ?? emptyWish())
  return panel.value?.open(trigger)
}

function row(index: number) {
  return rows.value?.children[index]?.querySelector<HTMLElement>('input')
}

async function addVariant() {
  const first = typed.value.variants.length
  for (let count = first ? 1 : 2; count; count--) {
    typed.value.variants.push({ ...emptyFields(), name: '', isPreferred: false })
    keys.value.push(nextKey++)
  }
  errors.value = []
  await nextTick()
  row(first)?.focus()
}

async function removeVariant(index: number) {
  const { variants } = typed.value
  // One version alone is not a choice.
  const [from, count] = variants.length === 2 ? [0, 2] : [index, 1]
  variants.splice(from, count)
  keys.value.splice(from, count)
  errors.value = []
  await nextTick()
  ;(row(Math.min(index, variants.length - 1)) ?? document.getElementById('add-variant'))?.focus()
}

function prefer(index: number, isPreferred: boolean) {
  typed.value.variants.forEach((variant, position) => {
    variant.isPreferred = isPreferred && position === index
  })
}

function request() {
  const { title, note, isFavorite, variants } = typed.value
  const body = {
    title,
    note: note.trim() || null,
    isFavorite,
    ...sentFields(typed.value),
    variants: variants.map((variant) => ({
      id: variant.id,
      name: variant.name,
      isPreferred: variant.isPreferred,
      ...sentFields(variant),
    })),
  }
  return url.value
    ? { method: 'PUT' as const, url: url.value, body }
    : { method: 'POST' as const, url: props.storeUrl!, body: creation.named(body) }
}

defineExpose({ open })
</script>

<template>
  <Panel
    ref="panel"
    v-slot="{ busy }"
    :title="url ? wishLabels.edit! : wishLabels.add!"
    :submit-label="url ? wishLabels.save! : wishLabels.add_short!"
    :waiting="sending > 0"
    :labels="labels"
    :announce="announce"
    :request="request"
    @refused="errors = $event"
    @close="reset(emptyWish())"
  >
    <p v-if="warning" class="account-notice account-badge-warning">
      <Eye aria-hidden="true" /><span>{{ warning }}</span>
    </p>
    <WishFields
      :key="opened"
      v-model="typed"
      :wish-labels="wishLabels"
      :images-url="imagesUrl"
      :preview-url="previewUrl"
      :errors="errors"
      :busy="busy"
      @sending="sending += $event"
    />
    <label class="admin-choice">
      <input v-model="typed.isFavorite" type="checkbox" :disabled="busy" />
      <Heart aria-hidden="true" />{{ wishLabels.favorite }}
    </label>
    <fieldset :disabled="busy" :aria-describedby="variantsError ? 'variants-error' : undefined">
      <legend>{{ wishLabels.variants }}</legend>
      <p class="list-form-help">{{ wishLabels.variants_help }}</p>
      <p id="variants-error" class="field-error" role="alert">{{ variantsError }}</p>
      <div ref="rows">
        <div
          v-for="(variant, index) in typed.variants"
          :key="keys[index]"
          class="variant-line"
          role="group"
          :aria-label="`${wishLabels.variant} ${index + 1}`"
        >
          <WishField
            v-model="variant.name"
            :label="wishLabels.variant_name!"
            :error="errorOf(`variants.${index}.name`)"
            required
          />
          <WishField
            v-model="variant.price"
            :label="wishLabels.price_field!"
            :error="errorOf(`variants.${index}.price`)"
            inputmode="decimal"
          />
          <div class="variant-wide">
            <WishField
              v-model="variant.url"
              :label="wishLabels.link!"
              :error="errorOf(`variants.${index}.url`)"
              inputmode="url"
              autocapitalize="none"
              :placeholder="wishLabels.link_placeholder"
            />
          </div>
          <LinkFill
            class="variant-wide"
            :url="previewUrl"
            :link="variant.url"
            :labels="wishLabels"
            :of="variant.name || `${wishLabels.variant} ${index + 1}`"
            :disabled="busy"
            :title="wishLabels.variant_name!"
            :empty="() => emptyOnes(variant, 'name')"
            :fill="(found) => fillEmpty(variant, 'name', found, 80)"
          />
          <PhotoField
            v-model="variant.image"
            class="variant-wide"
            :url="imagesUrl"
            :labels="wishLabels"
            :of="variant.name || `${wishLabels.variant} ${index + 1}`"
            :refusal="errorOf(`variants.${index}.imageId`)"
            @busy="sending += $event"
          />
          <label class="variant-preferred">
            <input
              type="checkbox"
              :checked="variant.isPreferred"
              @change="prefer(index, ($event.target as HTMLInputElement).checked)"
            />{{ wishLabels.variant_preferred }}
          </label>
          <Button type="button" variant="ghost" @click="removeVariant(index)">
            {{ wishLabels.variant_remove
            }}<span class="sr-only"
              >&nbsp;{{ variant.name || `${wishLabels.variant} ${index + 1}` }}</span
            >
          </Button>
        </div>
      </div>
      <Button
        v-if="typed.variants.length < 10"
        id="add-variant"
        class="variant-add"
        type="button"
        variant="ghost"
        @click="addVariant"
      >
        <Plus aria-hidden="true" />{{ wishLabels.variant_add }}
      </Button>
    </fieldset>
  </Panel>
</template>

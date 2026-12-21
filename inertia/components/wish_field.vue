<script setup lang="ts">
import { computed, useId } from 'vue'
import Input from '~/components/ui/input.vue'

defineOptions({ inheritAttrs: false })
const props = defineProps<{ label: string; error?: string; multiline?: boolean }>()
const model = defineModel<string>({ required: true })
const id = useId()
const described = computed(() => ({
  'id': id,
  'aria-invalid': props.error ? true : undefined,
  'aria-describedby': props.error ? `${id}-error` : undefined,
}))
</script>

<template>
  <div class="panel-field">
    <label :for="id">{{ label }}</label>
    <textarea
      v-if="multiline"
      v-bind="{ ...$attrs, ...described }"
      v-model="model"
      class="ui-input"
    />
    <Input v-else v-bind="{ ...$attrs, ...described }" v-model="model" />
    <p v-if="error" :id="`${id}-error`" class="field-error">{{ error }}</p>
  </div>
</template>

<script setup lang="ts">
import { router } from '@inertiajs/vue3'
import { DialogDescription } from 'reka-ui'
import { computed, nextTick, onMounted, onUnmounted, provide, ref } from 'vue'
import { Button } from '~/components/ui/button'
import DialogContent from '~/components/ui/dialog/dialog_content.vue'
import DialogTitle from '~/components/ui/dialog/dialog_title.vue'
import { failureText, jsonRequest } from '~/composables/json_request'
import { panelFailure, type PanelFailure } from '~/composables/panel_failure'
import type { FieldError } from '~/types'

/** A form in a panel: what was typed stays there until the server has accepted it. */
const props = defineProps<{
  title: string
  labels: Record<string, string>
  submitLabel: string
  waiting?: boolean
  /** Identifier of what takes the focus once the button that opened the panel is gone. */
  focusTarget?: string
  announce: (message: string) => void
  request: () => { method: 'POST' | 'PUT'; url: string; body: unknown }
}>()
const emit = defineEmits<{
  refused: [errors: FieldError[]]
  conflict: []
  saved: []
  /** The page shows what was saved: the button that opened the panel may be gone with it. */
  reloaded: []
  close: []
}>()

const dialog = ref<InstanceType<typeof DialogContent>>()
const form = ref<HTMLFormElement>()
const alert = ref<HTMLElement>()
const busy = ref(false)
const failure: PanelFailure['failure'] = ref(null)
const error = computed(() => (failure.value?.of === 'panel' ? failure.value.text : ''))
const photos: PanelFailure['photos'] = new Set()
provide(panelFailure, { failure, photos })
let opener: HTMLElement | null = null
let opening = 0

async function open(trigger: HTMLElement | null) {
  opening++
  opener = trigger
  busy.value = false
  failure.value = null
  props.announce('')
  const current = opening
  await nextTick()
  if (current !== opening) return
  dialog.value?.show()
  form.value?.querySelector<HTMLElement>('[data-first-field]')?.focus()
}

function fail(text: string) {
  failure.value = { of: 'panel', text }
}

function close() {
  dialog.value?.close()
  onClose()
}

function onClose() {
  if (dialog.value?.element?.open) return
  opening++
  busy.value = false
  emit('close')
  const focused = document.activeElement
  if (focused && focused !== document.body && !dialog.value?.element?.contains(focused)) return
  if (opener?.isConnected) opener.focus()
  else {
    const target = document.getElementById(props.focusTarget ?? '')
    ;(target ?? document.getElementById('main-content'))?.focus()
  }
}

function onPageHide() {
  if (dialog.value?.element?.open) close()
}

onMounted(() => window.addEventListener('pagehide', onPageHide))
onUnmounted(() => {
  opening++
  window.removeEventListener('pagehide', onPageHide)
})

async function submit() {
  if (busy.value || props.waiting) return
  const current = opening
  const stillOpen = () => current === opening && dialog.value?.element?.open
  busy.value = true
  failure.value = null
  emit('refused', [])
  try {
    for (const leaves of photos) if (!(await leaves()) || !stillOpen()) return
    const { method, url, body } = props.request()
    const response = await jsonRequest(method, url, body)
    if (response.redirected) {
      if (stillOpen()) window.location.assign(response.url)
      return
    }
    const result = await response.json()
    if (!dialog.value?.element?.isConnected) return
    if (response.ok) {
      emit('saved')
      if (stillOpen()) close()
      props.announce(result.message)
      router.reload({ onSuccess: () => emit('reloaded') })
    } else if (stillOpen()) {
      if (result.errors) emit('refused', result.errors)
      else fail(result.message ?? props.labels.failure)
      if (response.status === 409) emit('conflict')
    }
  } catch (reason) {
    if (stillOpen()) fail(failureText(reason, props.labels.failure!))
  } finally {
    if (stillOpen()) {
      busy.value = false
      await nextTick()
      const refused = form.value?.querySelector<HTMLElement>('[aria-invalid="true"]')
      const submitButton = form.value?.querySelector<HTMLElement>('[type="submit"]')
      // At the top of a panel that may be scrolled to its end: the focus brings the message back.
      if (stillOpen()) (refused ?? (error.value ? alert.value : submitButton))?.focus()
    }
  }
}

defineExpose({ open })
</script>

<template>
  <DialogContent
    ref="dialog"
    v-bind="$slots.help ? {} : { 'aria-describedby': undefined }"
    :close-label="labels.close!"
    @close="onClose"
  >
    <form ref="form" class="device-fields" @submit.prevent="submit">
      <DialogTitle tabindex="-1">{{ title }}</DialogTitle>
      <p class="device-status" role="status">{{ busy ? labels.busy : '' }}</p>
      <p ref="alert" class="device-status" role="alert" tabindex="-1">{{ error }}</p>
      <DialogDescription v-if="$slots.help" as="div"><slot name="help" /></DialogDescription>
      <slot :busy="busy" />
      <div class="device-actions panel-footer">
        <Button variant="secondary" type="button" @click="close">{{ labels.cancel }}</Button>
        <Button type="submit" :aria-busy="busy" :aria-disabled="busy || waiting">
          {{ busy ? labels.busy : submitLabel }}
        </Button>
      </div>
    </form>
  </DialogContent>
</template>

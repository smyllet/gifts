<script setup lang="ts">
import type { Component } from 'vue'
import { Copy, Share2 } from 'lucide-vue-next'
import { Link } from '@adonisjs/inertia/vue'
import { router } from '@inertiajs/vue3'
import { nextTick, onMounted, onUnmounted, ref, useId, watch } from 'vue'
import { Button } from '~/components/ui/button'
import DialogContent from '~/components/ui/dialog/dialog_content.vue'
import DialogTitle from '~/components/ui/dialog/dialog_title.vue'
import Input from '~/components/ui/input.vue'
import Status from '~/components/ui/status.vue'
import { jsonRequest } from '~/composables/json_request'

const props = defineProps<{
  title: string
  labels: Record<string, string>
  method: 'POST' | 'PUT' | 'DELETE'
  url: string
  field?: 'name' | 'exact' | 'select'
  initial?: string
  choices?: Array<{ id: string; name: string; help?: string }>
  focusTarget?: string
  announce?: (message: string) => void
  groups?: Array<{ id: string; name: string }>
  help?: string
  submitLabel?: string
  shortSubmitLabel?: string
  buttonLabel?: string
  shortLabel?: string
  icon?: Component
  ariaLabel?: string
  primary?: boolean
  quiet?: boolean
  manual?: boolean
  adminRight?: boolean
  linkKind?: 'invitation' | 'recovery'
}>()

const uid = useId()
const dialog = ref<InstanceType<typeof DialogContent>>()
let opener: HTMLElement | null = null
const input = ref<HTMLSelectElement>()
const nameInput = ref<InstanceType<typeof Input>>()
const cancel = ref<InstanceType<typeof Button>>()
const heading = ref<InstanceType<typeof DialogTitle>>()
const linkField = ref<InstanceType<typeof Input>>()
const value = ref('')
const selected = ref<string[]>([])
const matches = ref<Array<{ id: string; href: string; message: string }>>([])
const busy = ref(false)
const error = ref('')
const status = ref('')
const dialogStatus = ref('')
const link = ref('')
const canShare = ref(false)
let opening = 0

watch([value, selected], () => (matches.value = []))

function setStatus(message: string) {
  if (props.announce) props.announce(message)
  else status.value = message
}

function clear() {
  opening++
  link.value = ''
  if (linkField.value) linkField.value.$el.value = ''
  error.value = ''
  dialogStatus.value = ''
  busy.value = false
}

function close() {
  dialog.value?.close()
  onClose()
}

function onClose() {
  if (dialog.value?.element?.open) return
  clear()
  const focused = document.activeElement
  if (focused && focused !== document.body && !dialog.value?.element?.contains(focused)) return
  if (opener?.isConnected) opener.focus()
  else document.getElementById(props.focusTarget ?? 'main-content')?.focus()
}

function onPageHide() {
  if (dialog.value?.element?.open) close()
}

onMounted(() => {
  canShare.value = typeof navigator.share === 'function'
  window.addEventListener('pagehide', onPageHide)
})
onUnmounted(() => {
  clear()
  window.removeEventListener('pagehide', onPageHide)
})

async function open(trigger?: HTMLElement | null) {
  clear()
  const current = opening
  opener = trigger ?? (document.activeElement as HTMLElement | null)
  value.value = props.initial ?? ''
  selected.value = []
  matches.value = []
  setStatus('')
  await nextTick()
  if (current !== opening) return
  dialog.value?.show()
  if (props.field) (input.value ?? nameInput.value?.$el)?.focus()
  else if (props.linkKind === 'invitation') {
    heading.value?.$el.focus()
    void submit()
  } else cancel.value?.$el.focus()
}

defineExpose({ open })

async function submit() {
  if (busy.value || !dialog.value?.element?.open) return
  const current = opening
  const stillOpen = () => current === opening && dialog.value?.element?.open
  busy.value = true
  error.value = ''
  const body: Record<string, unknown> = {}
  if (props.field === 'name' || props.field === 'exact') body.name = value.value
  if (props.field === 'select') body.personId = value.value
  if (props.groups)
    Object.assign(body, { groupIds: selected.value, confirmed: matches.value.length > 0 })
  if (props.adminRight !== undefined) body.isAdmin = props.adminRight
  if (props.linkKind) body.kind = props.linkKind
  try {
    const response = await jsonRequest(props.method, props.url, body)
    if (response.redirected) {
      if (stillOpen()) window.location.assign(response.url)
      return
    }
    const result = await response.json()
    if (!dialog.value?.element?.isConnected) return
    if (!response.ok) {
      if (!stillOpen()) return
      matches.value = result.matches ?? []
      if (!matches.value.length)
        error.value = result.message ?? result.errors?.[0]?.message ?? props.labels.failure
    } else if (result.link) {
      if (stillOpen()) link.value = result.link
      else setStatus(result.message ?? props.labels.done)
      router.reload({ only: ['pending'] })
    } else if (result.href) {
      if (!stillOpen() && props.method !== 'DELETE') {
        setStatus(result.message ?? props.labels.done)
        router.reload()
        return
      }
      if (stillOpen()) close()
      router.visit(result.href, {
        onSuccess: async () => {
          if (result.message) router.flash('success', result.message)
          await nextTick()
          document.querySelector<HTMLElement>('#main-content')?.focus()
        },
      })
    } else {
      if (stillOpen()) close()
      setStatus(result.message ?? props.labels.done)
      const focusTarget = props.focusTarget
      router.reload({
        onFinish: async () => {
          await nextTick()
          if (document.activeElement === document.body)
            document.getElementById(focusTarget ?? 'main-content')?.focus()
        },
      })
    }
  } catch {
    if (stillOpen()) error.value = props.labels.failure!
  } finally {
    if (stillOpen()) {
      busy.value = false
      await nextTick()
      if (stillOpen() && link.value) linkField.value?.$el.focus()
      else if (stillOpen() && !dialog.value?.element?.contains(document.activeElement)) {
        ;(input.value ?? nameInput.value?.$el ?? cancel.value?.$el)?.focus()
      }
    }
  }
}

async function copy() {
  const current = opening
  try {
    await navigator.clipboard.writeText(link.value)
    if (current === opening) dialogStatus.value = props.labels.copied!
  } catch {
    if (current === opening) error.value = props.labels.failure!
  }
}

async function share() {
  const current = opening
  try {
    await navigator.share({ url: link.value })
  } catch (reason) {
    if (current === opening && !(reason instanceof DOMException && reason.name === 'AbortError')) {
      error.value = props.labels.failure!
    }
  }
}
</script>

<template>
  <Button
    v-if="!manual"
    :variant="primary ? 'default' : quiet ? 'ghost' : 'secondary'"
    :aria-label="ariaLabel ?? (shortLabel ? title : undefined)"
    type="button"
    @click="open($event.currentTarget as HTMLElement)"
  >
    <component :is="icon" v-if="icon" aria-hidden="true" />
    <template v-if="shortLabel">
      <span class="mobile-label">{{ shortLabel }}</span>
      <span class="desktop-label">{{ buttonLabel ?? title }}</span>
    </template>
    <template v-else>{{ buttonLabel ?? title }}</template>
  </Button>
  <Status v-if="!props.announce" v-model="status" />

  <DialogContent
    ref="dialog"
    :aria-describedby="undefined"
    :close-label="labels.close!"
    @close="onClose"
  >
    <form class="device-fields" @submit.prevent="submit">
      <DialogTitle ref="heading" tabindex="-1">{{ title }}</DialogTitle>
      <p class="device-status" role="status">{{ busy ? labels.busy : dialogStatus }}</p>
      <p class="device-status" role="alert">{{ error }}</p>

      <template v-if="link && linkKind">
        <label :for="`${uid}-link`">{{ labels[linkKind] }}</label>
        <Input :id="`${uid}-link`" ref="linkField" :value="link" readonly />
        <div class="device-actions">
          <Button type="button" @click="copy"><Copy aria-hidden="true" />{{ labels.copy }}</Button>
          <Button v-if="canShare" type="button" variant="secondary" @click="share">
            <Share2 aria-hidden="true" />{{ labels.share }}
          </Button>
        </div>
      </template>
      <template v-else>
        <p v-if="help">{{ help }}</p>
        <div v-if="field === 'name' || field === 'exact'" class="panel-field">
          <label :for="`${uid}-name`">{{
            field === 'exact' ? labels.exact_name : labels.name
          }}</label>
          <Input :id="`${uid}-name`" ref="nameInput" v-model="value" :readonly="busy" required />
        </div>
        <div v-if="field === 'select'" class="panel-field">
          <label :for="`${uid}-person`">{{ labels.select_person }}</label>
          <select :id="`${uid}-person`" ref="input" v-model="value" :disabled="busy" required>
            <option value="">{{ labels.select_person }}</option>
            <option v-for="person in choices" :key="person.id" :value="person.id">
              {{ person.name }}
            </option>
          </select>
        </div>
        <p v-if="field === 'select' && choices?.some((person) => person.help)" aria-live="polite">
          {{ choices.find((person) => person.id === value)?.help }}
        </p>
        <fieldset v-if="groups?.length" :disabled="busy">
          <legend>{{ labels.groups }}</legend>
          <label v-for="group in groups" :key="group.id" class="admin-choice">
            <input v-model="selected" type="checkbox" :value="group.id" />
            <bdi>{{ group.name }}</bdi>
          </label>
        </fieldset>
      </template>
      <div class="device-status" aria-live="polite">
        <ul v-if="matches.length">
          <li v-for="match in matches" :key="match.id">
            <Link :href="match.href">{{ match.message }}</Link>
          </li>
        </ul>
      </div>
      <div class="device-actions panel-footer">
        <Button ref="cancel" variant="secondary" type="button" @click="close">
          {{ link ? labels.close : labels.cancel }}
        </Button>
        <Button
          v-if="!link && (linkKind !== 'invitation' || error)"
          :variant="method === 'DELETE' ? 'destructive' : 'default'"
          type="submit"
          :aria-busy="busy"
          :aria-label="
            shortSubmitLabel && !busy && !matches.length ? (submitLabel ?? title) : undefined
          "
          :disabled="busy"
        >
          {{
            busy
              ? labels.busy
              : matches.length
                ? labels.create_anyway
                : (shortSubmitLabel ?? submitLabel ?? title)
          }}
        </Button>
      </div>
    </form>
  </DialogContent>
</template>

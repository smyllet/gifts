<script setup lang="ts">
import { Link } from '@adonisjs/inertia/vue'
import { router } from '@inertiajs/vue3'
import { nextTick, onMounted, onUnmounted, ref, useId, watch } from 'vue'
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
  buttonLabel?: string
  primary?: boolean
  adminRight?: boolean
  linkKind?: 'invitation' | 'recovery'
}>()

const uid = useId()
const trigger = ref<HTMLButtonElement>()
const dialog = ref<HTMLDialogElement>()
const input = ref<HTMLInputElement | HTMLSelectElement>()
const cancel = ref<HTMLButtonElement>()
const heading = ref<HTMLElement>()
const linkField = ref<HTMLInputElement>()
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
  if (linkField.value) linkField.value.value = ''
  error.value = ''
  dialogStatus.value = ''
  busy.value = false
}

function close() {
  dialog.value?.close()
  clear()
  if (document.activeElement === document.body) trigger.value?.focus()
}

function onClose() {
  if (!dialog.value?.open) {
    clear()
    if (document.activeElement === document.body) trigger.value?.focus()
  }
}

function onPageHide() {
  if (dialog.value?.open) close()
}

onMounted(() => {
  canShare.value = typeof navigator.share === 'function'
  window.addEventListener('pagehide', onPageHide)
})
onUnmounted(() => {
  clear()
  window.removeEventListener('pagehide', onPageHide)
})

async function open() {
  clear()
  const current = opening
  value.value = props.initial ?? ''
  selected.value = []
  matches.value = []
  setStatus('')
  await nextTick()
  if (current !== opening) return
  dialog.value?.showModal()
  if (props.field) input.value?.focus()
  else if (props.linkKind === 'invitation') {
    heading.value?.focus()
    void submit()
  } else cancel.value?.focus()
}

async function submit() {
  if (busy.value || !dialog.value?.open) return
  const current = opening
  const stillOpen = () => current === opening && dialog.value?.open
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
    if (!stillOpen()) return
    if (response.redirected) {
      window.location.assign(response.url)
      return
    }
    const result = await response.json()
    if (!stillOpen()) return
    if (!response.ok) {
      matches.value = result.matches ?? []
      if (!matches.value.length)
        error.value = result.message ?? result.errors?.[0]?.message ?? props.labels.failure
    } else if (result.link) {
      link.value = result.link
      router.reload({ only: ['pending'] })
    } else if (result.href) {
      close()
      router.visit(result.href, {
        onSuccess: async () => {
          await nextTick()
          document.querySelector<HTMLElement>('#main-content')?.focus()
        },
      })
    } else {
      close()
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
      if (stillOpen() && link.value) linkField.value?.focus()
      else if (stillOpen() && !dialog.value?.contains(document.activeElement)) {
        ;(input.value ?? cancel.value)?.focus()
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
  <button
    ref="trigger"
    :class="primary ? 'button' : 'device-secondary'"
    type="button"
    @click="open"
  >
    {{ buttonLabel ?? title }}
  </button>
  <p v-if="!props.announce" class="device-status" role="status">{{ status }}</p>

  <dialog
    ref="dialog"
    class="device-dialog"
    :aria-labelledby="`${uid}-title`"
    @close="onClose"
    @cancel.prevent="close"
  >
    <form class="device-fields" @submit.prevent="submit">
      <h2 :id="`${uid}-title`" ref="heading" tabindex="-1">{{ title }}</h2>
      <p class="device-status" role="status">{{ busy ? labels.busy : dialogStatus }}</p>
      <p class="device-status" role="alert">{{ error }}</p>

      <template v-if="link && linkKind">
        <label :for="`${uid}-link`">{{ labels[linkKind] }}</label>
        <input :id="`${uid}-link`" ref="linkField" :value="link" readonly />
        <div class="device-actions">
          <button type="button" class="button" @click="copy">{{ labels.copy }}</button>
          <button v-if="canShare" type="button" class="device-secondary" @click="share">
            {{ labels.share }}
          </button>
        </div>
      </template>
      <template v-else>
        <p v-if="help">{{ help }}</p>
        <template v-if="field === 'name' || field === 'exact'">
          <label :for="`${uid}-name`">{{
            field === 'exact' ? labels.exact_name : labels.name
          }}</label>
          <input :id="`${uid}-name`" ref="input" v-model="value" :readonly="busy" required />
        </template>
        <template v-if="field === 'select'">
          <label :for="`${uid}-person`">{{ labels.select_person }}</label>
          <select :id="`${uid}-person`" ref="input" v-model="value" :disabled="busy" required>
            <option value="">{{ labels.select_person }}</option>
            <option v-for="person in choices" :key="person.id" :value="person.id">
              {{ person.name }}
            </option>
          </select>
          <p v-if="choices?.some((person) => person.help)" aria-live="polite">
            {{ choices.find((person) => person.id === value)?.help }}
          </p>
        </template>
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
      <div class="device-actions">
        <button ref="cancel" class="device-secondary" type="button" @click="close">
          {{ link ? labels.close : labels.cancel }}
        </button>
        <button
          v-if="!link && (linkKind !== 'invitation' || error)"
          class="button"
          type="submit"
          :disabled="busy"
        >
          {{ busy ? labels.busy : matches.length ? labels.create_anyway : (submitLabel ?? title) }}
        </button>
      </div>
    </form>
  </dialog>
</template>

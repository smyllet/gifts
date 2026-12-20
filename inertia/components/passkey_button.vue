<script setup lang="ts">
import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
} from '@simplewebauthn/browser'
import { nextTick, onMounted, ref } from 'vue'

const props = defineProps<{
  mode: 'login' | 'register'
  optionsUrl: string
  submitUrl: string
  label: string
  busyLabel: string
  failure: string
  unsupported: string
  copyLabel: string
  copied: string
}>()

const available = ref(true)
const busy = ref(false)
const message = ref('')
const failureMessage = ref('')
const alert = ref<HTMLElement | null>(null)
const address = ref('')
const addressField = ref<HTMLInputElement | null>(null)

onMounted(() => {
  const agent = navigator.userAgent
  available.value = browserSupportsWebAuthn() && !/FBAN|FBAV|Instagram|WhatsApp|; wv\)/i.test(agent)
})

async function post(url: string, body?: unknown) {
  const xsrf = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/)?.[1]
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Accept': 'application/json',
      'Content-Type': 'application/json',
      'X-XSRF-TOKEN': xsrf ? decodeURIComponent(xsrf) : '',
    },
    body: JSON.stringify(body ?? {}),
  })
  const data = await response.json()
  if (!response.ok) {
    const detail = data.message ?? data.errors?.[0]?.message
    failureMessage.value = typeof detail === 'string' ? detail : props.failure
    throw new Error('Passkey request refused')
  }
  return data
}

async function submit() {
  if (busy.value) return
  busy.value = true
  message.value = ''
  failureMessage.value = ''
  try {
    const optionsJSON = await post(props.optionsUrl)
    const result =
      props.mode === 'register'
        ? await startRegistration({ optionsJSON })
        : await startAuthentication({ optionsJSON })
    const { redirect } = await post(props.submitUrl, result)
    window.location.replace(redirect)
  } catch {
    failureMessage.value ||= props.failure
    await nextTick()
    alert.value?.focus()
  } finally {
    busy.value = false
  }
}

async function copyAddress() {
  try {
    await navigator.clipboard.writeText(window.location.href)
    message.value = props.copied
  } catch {
    address.value = window.location.href
    await nextTick()
    addressField.value?.focus()
    addressField.value?.select()
  }
}
</script>

<template>
  <div class="auth-controls">
    <template v-if="available">
      <button type="button" class="button" :aria-busy="busy" :aria-disabled="busy" @click="submit">
        {{ busy ? busyLabel : label }}
      </button>
      <slot />
    </template>
    <template v-else>
      <p>{{ unsupported }}</p>
      <button type="button" class="button" @click="copyAddress">{{ copyLabel }}</button>
      <input
        v-if="address"
        ref="addressField"
        class="copy-address"
        :aria-label="copyLabel"
        :value="address"
        readonly
      />
    </template>
    <p v-if="failureMessage" ref="alert" role="alert" tabindex="-1">{{ failureMessage }}</p>
    <p v-if="message" role="status">{{ message }}</p>
  </div>
</template>

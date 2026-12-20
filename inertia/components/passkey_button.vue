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
  failure: string
  unsupported: string
  copyLabel: string
  copied: string
}>()

const available = ref(true)
const busy = ref(false)
const message = ref('')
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
    message.value = typeof data.message === 'string' ? data.message : props.failure
    throw new Error('Passkey request refused')
  }
  return data
}

async function submit() {
  if (busy.value) return
  busy.value = true
  message.value = ''
  try {
    const optionsJSON = await post(props.optionsUrl)
    const result =
      props.mode === 'register'
        ? await startRegistration({ optionsJSON })
        : await startAuthentication({ optionsJSON })
    const { redirect } = await post(props.submitUrl, result)
    window.location.replace(redirect)
  } catch {
    message.value ||= props.failure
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
    <button v-if="available" type="button" class="button" :aria-disabled="busy" @click="submit">
      {{ label }}
    </button>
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
    <p v-if="message" role="status">{{ message }}</p>
  </div>
</template>

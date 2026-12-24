<script setup lang="ts">
import Input from '~/components/ui/input.vue'
import { Button } from '~/components/ui/button'
import {
  browserSupportsWebAuthn,
  WebAuthnError,
  startAuthentication,
  startRegistration,
} from '@simplewebauthn/browser'
import { nextTick, onMounted, ref } from 'vue'
import { jsonRequest } from '~/composables/json_request'
import { accountChanged } from '~/account_history'

const props = defineProps<{
  mode: 'login' | 'register'
  optionsUrl: string
  submitUrl: string
  label: string
  busyLabel: string
  failure: string
  alreadyRegistered?: string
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
const addressField = ref<InstanceType<typeof Input> | null>(null)

onMounted(() => {
  const agent = navigator.userAgent
  available.value = browserSupportsWebAuthn() && !/FBAN|FBAV|Instagram|WhatsApp|; wv\)/i.test(agent)
})

async function post(url: string, body?: unknown) {
  const response = await jsonRequest('POST', url, body)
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
    accountChanged()
    window.location.replace(redirect)
  } catch (error) {
    if (
      props.alreadyRegistered &&
      error instanceof WebAuthnError &&
      error.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED'
    ) {
      failureMessage.value = props.alreadyRegistered
    }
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
    addressField.value?.$el.focus()
    addressField.value?.$el.select()
  }
}
</script>

<template>
  <div class="auth-controls">
    <template v-if="available">
      <Button type="button" :aria-busy="busy" :aria-disabled="busy" @click="submit">
        {{ busy ? busyLabel : label }}
      </Button>
      <slot />
    </template>
    <template v-else>
      <p>{{ unsupported }}</p>
      <Button type="button" @click="copyAddress">{{ copyLabel }}</Button>
      <Input v-if="address" ref="addressField" :aria-label="copyLabel" :value="address" readonly />
    </template>
    <p v-if="failureMessage" ref="alert" role="alert" tabindex="-1">{{ failureMessage }}</p>
    <p v-if="message" role="status">{{ message }}</p>
  </div>
</template>

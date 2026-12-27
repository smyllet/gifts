<script setup lang="ts">
import { router } from '@inertiajs/vue3'
import { Bell, BellOff } from 'lucide-vue-next'
import { onMounted, ref, watch } from 'vue'
import { Button } from '~/components/ui/button'
import Card from '~/components/ui/card.vue'
import { failureText, jsonRequest } from '~/composables/json_request'
import type { PushOffer } from '~/types'

const props = defineProps<{ push: PushOffer; announce: (message: string) => void }>()
/** Only the browser knows: nothing shows before it says so. */
const isOffered = ref(false)
const isOn = ref(false)
const busy = ref(false)

/** The permission can have been taken back in the settings of the browser. */
function readState() {
  isOn.value = props.push.subscribed && Notification.permission === 'granted'
}

onMounted(() => {
  isOffered.value =
    'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
  if (isOffered.value) readState()
})
watch(
  () => props.push,
  () => isOffered.value && readState()
)

/** The worker is installed with the first page: it can still be on its way, or never come. */
async function pushManager() {
  let timer: number | undefined
  const late = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => reject(new Error('No service worker')), 10_000)
  })
  try {
    const { pushManager: manager } = await Promise.race([navigator.serviceWorker.ready, late])
    return manager
  } finally {
    clearTimeout(timer)
  }
}

async function forget() {
  const registration = await navigator.serviceWorker.getRegistration()
  const subscription = await registration?.pushManager.getSubscription()
  await subscription?.unsubscribe()
}

async function subscribe() {
  const manager = await pushManager()
  const options = { userVisibleOnly: true, applicationServerKey: props.push.publicKey }
  try {
    return await manager.subscribe(options)
  } catch (error) {
    // One made with the former keys of the instance is in the way.
    if (!(await manager.getSubscription())) throw error
    await forget()
    return manager.subscribe(options)
  }
}

/** Asks the browser first: it only does so right after a gesture. */
async function enable() {
  if ((await Notification.requestPermission()) !== 'granted')
    return props.announce(props.push.texts.denied)
  const subscription = await subscribe()
  const { endpoint, keys } = subscription.toJSON()
  let kept = false
  try {
    kept = await send('POST', { endpoint, keys })
  } finally {
    if (!kept) await forget().catch(() => {})
  }
}

async function disable() {
  // The server is what sends: once it has forgotten the device, the rest is only tidying up.
  if (await send('DELETE')) await forget().catch(() => {})
}

async function send(method: string, body?: unknown) {
  const response = await jsonRequest(method, props.push.url, body)
  if (response.redirected) {
    window.location.assign(response.url)
    return false
  }
  const { message } = await response.json()
  props.announce(message ?? props.push.texts.failure)
  if (response.ok) isOn.value = method === 'POST'
  // Refused in the neutral view: the page is out of date.
  if (response.ok || response.status === 409) router.reload()
  return response.ok
}

async function toggle() {
  if (busy.value) return
  busy.value = true
  props.announce('')
  try {
    await (isOn.value ? disable() : enable())
  } catch (reason) {
    props.announce(failureText(reason, props.push.texts.failure))
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <Card v-if="isOffered" class="push-card">
    <p id="push-offer">{{ isOn ? push.texts.titleOn : push.texts.title }} {{ push.texts.help }}</p>
    <Button
      type="button"
      variant="secondary"
      aria-describedby="push-offer"
      :aria-busy="busy"
      :aria-disabled="busy"
      @click="toggle"
    >
      <component :is="isOn ? BellOff : Bell" aria-hidden="true" />
      {{ busy ? push.texts.busy : isOn ? push.texts.disable : push.texts.enable }}
    </Button>
  </Card>
</template>

<script setup lang="ts">
import { Form } from '@adonisjs/inertia/vue'
import { Head, router, usePage } from '@inertiajs/vue3'
import { House, UserRound } from 'lucide-vue-next'
import { nextTick, ref } from 'vue'
import { jsonRequest } from '~/composables/json_request'
import AppLayout from '~/layouts/app_layout.vue'

type Device = {
  id: string
  name: string
  added: string
  lastUsed: string | null
  updateUrl: string
  deleteUrl: string
}
type DeviceLink = { address: string; code: string; qr: { size: number; path: string } }
type Action = 'add' | 'rename' | 'remove' | 'disconnect'

const props = defineProps<{
  brand: string
  title: string
  name: string
  homeLabel: string
  homeUrl: string
  meUrl: string
  navigationLabel: string
  skipLabel: string
  logoutLabel: string
  addUrl: string
  sessionsUrl: string
  devices: Device[]
  labels: Record<string, string>
}>()

const dialog = ref<HTMLDialogElement>()
const dialogTitle = ref<HTMLElement>()
const nameInput = ref<HTMLInputElement>()
const cancelButton = ref<HTMLButtonElement>()
const errorTarget = ref<HTMLElement>()
const linkTarget = ref<HTMLElement>()
const addButton = ref<HTMLButtonElement>()
const action = ref<Action>('add')
const device = ref<Device>()
const deviceName = ref('')
const busy = ref(false)
const error = ref('')
const status = ref('')
const link = ref<DeviceLink>()
let opener: HTMLElement | null = null

async function open(nextAction: Action, target?: Device) {
  opener = document.activeElement as HTMLElement
  action.value = nextAction
  device.value = target
  deviceName.value = target?.name ?? ''
  error.value = ''
  link.value = undefined
  status.value = ''
  await nextTick()
  dialog.value?.showModal()
  if (nextAction === 'rename') nameInput.value?.focus()
  else if (nextAction === 'add') {
    dialogTitle.value?.focus()
    void submit()
  } else cancelButton.value?.focus()
}

function closed() {
  link.value = undefined
  if (opener?.isConnected) opener.focus()
  else addButton.value?.focus()
}

async function submit() {
  if (busy.value) return
  const requests = {
    add: ['POST', props.addUrl],
    rename: ['PUT', device.value?.updateUrl],
    remove: ['DELETE', device.value?.deleteUrl],
    disconnect: ['DELETE', props.sessionsUrl],
  }
  const [method, url] = requests[action.value]
  if (!method || !url) return
  error.value = ''
  busy.value = true
  try {
    const response = await jsonRequest(
      method,
      url,
      action.value === 'rename' ? { name: deviceName.value } : {}
    )
    if (response.redirected) {
      window.location.assign(response.url)
      return
    }
    const data = await response.json()
    if (!response.ok) {
      error.value = data.message ?? data.errors?.[0]?.message ?? props.labels.failure
    } else if (action.value === 'add') {
      link.value = data
    } else {
      status.value = data.message
      dialog.value?.close()
      router.reload({
        only: ['devices'],
        onFinish: () => {
          if (!opener?.isConnected) addButton.value?.focus()
        },
      })
    }
  } catch {
    error.value = props.labels.failure!
  } finally {
    busy.value = false
  }
  if (error.value) {
    await nextTick()
    errorTarget.value?.focus()
  } else if (link.value) {
    await nextTick()
    linkTarget.value?.focus()
  }
}
</script>

<template>
  <Head :title="`${title} - ${brand}`" />
  <AppLayout
    :title="title"
    :navigation-label="navigationLabel"
    :skip-label="skipLabel"
    :items="[
      { href: homeUrl, label: homeLabel, icon: House },
      { href: meUrl, label: title, icon: UserRound, current: true },
    ]"
  >
    <div class="me-page">
      <p class="me-name">{{ props.name }}</p>
      <p v-if="usePage().flash.error" role="alert">{{ usePage().flash.error }}</p>
      <p class="device-status" role="status">{{ status }}</p>
      <section class="device-fields" aria-labelledby="devices-heading">
        <h2 id="devices-heading">{{ labels.devices }}</h2>
        <button ref="addButton" class="button" type="button" @click="open('add')">
          {{ labels.add }}
        </button>
        <p v-if="!devices.length">{{ labels.empty }}</p>
        <ul v-else class="device-list">
          <li v-for="item in devices" :key="item.id" class="device-card">
            <h3>{{ item.name }}</h3>
            <dl>
              <dt>{{ labels.added_on }}</dt>
              <dd>{{ item.added }}</dd>
              <dt>{{ labels.last_used }}</dt>
              <dd>{{ item.lastUsed ?? labels.never_used }}</dd>
            </dl>
            <div class="device-actions">
              <button class="device-secondary" type="button" @click="open('rename', item)">
                {{ labels.rename }} <span class="sr-only">{{ item.name }}</span>
              </button>
              <button
                class="device-secondary"
                type="button"
                :disabled="devices.length === 1"
                @click="open('remove', item)"
              >
                {{ labels.remove }} <span class="sr-only">{{ item.name }}</span>
              </button>
            </div>
            <p v-if="devices.length === 1">{{ labels.last_device }}</p>
          </li>
        </ul>
      </section>
      <button class="device-secondary" type="button" @click="open('disconnect')">
        {{ labels.disconnect }}
      </button>
      <Form v-slot="{ processing }" route="sessions.destroy">
        <button
          class="device-secondary"
          type="submit"
          :disabled="processing"
          :aria-busy="processing"
        >
          {{ processing ? labels.busy : logoutLabel }}
        </button>
      </Form>
    </div>

    <dialog
      ref="dialog"
      class="device-dialog"
      aria-labelledby="device-dialog-title"
      @close="closed"
      @cancel="busy && $event.preventDefault()"
    >
      <form class="device-fields" @submit.prevent="submit">
        <h2 id="device-dialog-title" ref="dialogTitle" tabindex="-1">{{ labels[action] }}</h2>
        <p class="device-status" role="status">{{ busy ? labels.busy : '' }}</p>
        <p v-if="error" ref="errorTarget" role="alert" tabindex="-1">{{ error }}</p>
        <template v-if="link">
          <p ref="linkTarget" tabindex="-1">{{ labels.scan }}</p>
          <svg
            class="device-qr"
            role="img"
            :aria-label="labels.qr"
            :viewBox="`0 0 ${link.qr.size} ${link.qr.size}`"
          >
            <path :d="link.qr.path" />
          </svg>
          <p>
            {{ labels.address }} <a :href="link.address">{{ link.address }}</a>
          </p>
          <p>
            {{ labels.code }} <code>{{ link.code }}</code>
          </p>
          <p>{{ labels.expires }}</p>
        </template>
        <template v-else-if="action === 'rename'">
          <label for="device-name">{{ labels.device_name }}</label>
          <input id="device-name" ref="nameInput" v-model="deviceName" required :readonly="busy" />
        </template>
        <template v-else-if="action === 'remove'">
          <p>
            <bdi>{{ device?.name }}</bdi>
          </p>
          <p>{{ labels.remove_help }}</p>
        </template>
        <p v-else-if="action === 'disconnect'">{{ labels.disconnect_help }}</p>
        <div class="device-actions">
          <button
            ref="cancelButton"
            class="device-secondary"
            type="button"
            :disabled="busy"
            @click="dialog?.close()"
          >
            {{ link ? labels.close : labels.cancel }}
          </button>
          <button
            v-if="!link && (action !== 'add' || error)"
            class="button"
            type="submit"
            :disabled="busy"
            :aria-busy="busy"
          >
            {{ busy ? labels.busy : labels[action] }}
          </button>
        </div>
      </form>
    </dialog>
  </AppLayout>
</template>

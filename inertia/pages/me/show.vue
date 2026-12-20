<script setup lang="ts">
import { Form, Link } from '@adonisjs/inertia/vue'
import { Head, router, usePage } from '@inertiajs/vue3'
import { House, UserRound } from 'lucide-vue-next'
import { nextTick, ref } from 'vue'
import { jsonRequest } from '~/composables/json_request'
import AdminAction from '~/components/admin_action.vue'
import ManagerList from '~/components/manager_list.vue'
import type { ManagerChoice, ManagerEntry } from '~/types'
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
type Action = 'add' | 'rename' | 'rename_person' | 'remove' | 'disconnect'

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
  adminUrl: string | null
  adminLabel: string
  updateUrl: string
  addUrl: string
  sessionsUrl: string
  devices: Device[]
  managers: ManagerEntry[]
  managedPeople: ManagerEntry[]
  managerChoices: ManagerChoice[]
  managerStoreUrl: string
  managerLabels: Record<string, string>
  labels: Record<string, string>
}>()

const dialog = ref<HTMLDialogElement>()
const dialogTitle = ref<HTMLElement>()
const nameInput = ref<HTMLInputElement>()
const cancelButton = ref<HTMLButtonElement>()
const submitButton = ref<HTMLButtonElement>()
const linkTarget = ref<HTMLElement>()
const addButton = ref<HTMLButtonElement>()
const action = ref<Action>('add')
const device = ref<Device>()
const deviceName = ref('')
const busy = ref(false)
const error = ref('')
const status = ref('')
const managerStatus = ref('')
const managedPeopleStatus = ref('')
const link = ref<DeviceLink>()
let opening: { opener: HTMLButtonElement } | undefined

async function open(event: MouseEvent, nextAction: Action, target?: Device) {
  if (dialog.value?.open) return
  const nextOpening = { opener: event.currentTarget as HTMLButtonElement }
  cleanUpClosedDialog()
  opening = nextOpening
  action.value = nextAction
  device.value = target
  deviceName.value = nextAction === 'rename_person' ? props.name : (target?.name ?? '')
  status.value = ''
  await nextTick()
  if (opening !== nextOpening) return
  dialog.value?.showModal()
  if (nextAction === 'rename' || nextAction === 'rename_person') nameInput.value?.focus()
  else if (nextAction === 'add') {
    dialogTitle.value?.focus()
    void submit()
  } else cancelButton.value?.focus()
}

function restoreLostFocus(opener: HTMLButtonElement) {
  const focused = document.activeElement
  if (
    dialog.value?.open ||
    (focused?.isConnected && focused !== document.body && !focused.matches(':disabled'))
  )
    return
  if (opener.isConnected && !opener.disabled) opener.focus()
  else addButton.value?.focus()
}

function cleanUpClosedDialog() {
  if (dialog.value?.open || !opening) return
  const { opener } = opening
  opening = undefined
  link.value = undefined
  error.value = ''
  busy.value = false
  restoreLostFocus(opener)
}

function close() {
  dialog.value?.close()
  cleanUpClosedDialog()
}

async function submit() {
  const submitted = opening
  if (!submitted || !dialog.value?.open || busy.value) return
  const requestedAction = action.value
  const target = device.value
  const requests = {
    add: ['POST', props.addUrl],
    rename: ['PUT', target?.updateUrl],
    rename_person: ['PUT', props.updateUrl],
    remove: ['DELETE', target?.deleteUrl],
    disconnect: ['DELETE', props.sessionsUrl],
  }
  const [method, url] = requests[requestedAction]
  if (!method || !url) return
  const isCurrent = () => opening === submitted && dialog.value?.open
  error.value = ''
  busy.value = true
  try {
    const response = await jsonRequest(
      method,
      url,
      requestedAction === 'rename' || requestedAction === 'rename_person'
        ? { name: deviceName.value }
        : {}
    )
    if (response.redirected) {
      if (isCurrent()) window.location.assign(response.url)
      return
    }
    const data = await response.json()
    if (!response.ok) {
      if (isCurrent()) {
        error.value = data.message ?? data.errors?.[0]?.message ?? props.labels.failure
      }
    } else if (requestedAction === 'add') {
      if (isCurrent()) {
        link.value = data
        await nextTick()
        if (isCurrent()) linkTarget.value?.focus()
      }
    } else if (dialog.value?.isConnected) {
      const wasCurrent = isCurrent()
      const { opener } = submitted
      status.value = data.message
      if (wasCurrent) close()
      router.reload({
        only: requestedAction === 'rename_person' ? ['name'] : ['devices'],
        onFinish: async () => {
          await nextTick()
          if (requestedAction === 'remove') restoreLostFocus(opener)
        },
      })
    }
  } catch {
    if (isCurrent()) error.value = props.labels.failure!
  } finally {
    if (isCurrent()) {
      busy.value = false
      if (error.value) {
        await nextTick()
        if (isCurrent() && !dialog.value?.contains(document.activeElement)) {
          ;(submitButton.value ?? cancelButton.value)?.focus()
        }
      }
    }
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
        <button ref="addButton" class="button" type="button" @click="open($event, 'add')">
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
              <button class="device-secondary" type="button" @click="open($event, 'rename', item)">
                {{ labels.rename }} <span class="sr-only">{{ item.name }}</span>
              </button>
              <button
                class="device-secondary"
                type="button"
                :disabled="devices.length === 1"
                @click="open($event, 'remove', item)"
              >
                {{ labels.remove }} <span class="sr-only">{{ item.name }}</span>
              </button>
            </div>
            <p v-if="devices.length === 1">{{ labels.last_device }}</p>
          </li>
        </ul>
      </section>
      <section class="device-fields" aria-labelledby="my-managers">
        <h2 id="my-managers" tabindex="-1">{{ managerLabels.my_managers }}</h2>
        <p class="device-status" aria-live="polite" aria-atomic="true">{{ managerStatus }}</p>
        <p>{{ managerLabels.capabilities }}</p>
        <ManagerList
          :people="managers"
          :labels="labels"
          :empty="managerLabels.empty!"
          :help="managerLabels.remove_help!"
          focus-target="my-managers"
          :announce="(message) => (managerStatus = message)"
        />
        <AdminAction
          v-if="managerChoices.length"
          :title="managerLabels.add!"
          :labels="labels"
          method="POST"
          :url="managerStoreUrl"
          field="select"
          :choices="managerChoices"
          focus-target="my-managers"
          :announce="(message) => (managerStatus = message)"
        />
        <p v-else>{{ managerLabels.no_choices }}</p>
      </section>
      <section class="device-fields" aria-labelledby="managed-people">
        <h2 id="managed-people" tabindex="-1">{{ managerLabels.managed_people }}</h2>
        <p class="device-status" aria-live="polite" aria-atomic="true">{{ managedPeopleStatus }}</p>
        <ManagerList
          :people="managedPeople"
          :labels="labels"
          :empty="managerLabels.empty_managed!"
          :help="managerLabels.resign_help!"
          focus-target="managed-people"
          :announce="(message) => (managedPeopleStatus = message)"
        />
      </section>

      <button class="device-secondary" type="button" @click="open($event, 'disconnect')">
        {{ labels.disconnect }}
      </button>
      <button class="device-secondary" type="button" @click="open($event, 'rename_person')">
        {{ labels.rename_person }}
      </button>
      <Link v-if="adminUrl" class="device-secondary" :href="adminUrl">{{ adminLabel }}</Link>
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
      id="device-dialog"
      ref="dialog"
      class="device-dialog"
      aria-labelledby="device-dialog-title"
      @cancel.prevent="!busy && close()"
      @close="cleanUpClosedDialog"
    >
      <form class="device-fields" @submit.prevent="submit">
        <h2 id="device-dialog-title" ref="dialogTitle" tabindex="-1">{{ labels[action] }}</h2>
        <p class="device-status" role="status">{{ busy ? labels.busy : '' }}</p>
        <p class="device-status" role="alert">{{ error }}</p>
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
        <template v-else-if="action === 'rename' || action === 'rename_person'">
          <label for="device-name">{{
            action === 'rename_person' ? labels.name : labels.device_name
          }}</label>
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
            @click="close()"
          >
            {{ link ? labels.close : labels.cancel }}
          </button>
          <button
            v-if="!link && (action !== 'add' || error)"
            ref="submitButton"
            class="button"
            type="submit"
            :disabled="busy"
            :aria-busy="busy"
          >
            {{ busy ? labels.busy : action === 'rename_person' ? labels.save : labels[action] }}
          </button>
        </div>
      </form>
    </dialog>
  </AppLayout>
</template>

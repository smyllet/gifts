<script setup lang="ts">
import DialogContent from '~/components/ui/dialog/dialog_content.vue'
import DialogTitle from '~/components/ui/dialog/dialog_title.vue'
import ActionMenu from '~/components/action_menu.vue'
import DropdownMenuItem from '~/components/ui/dropdown-menu/dropdown_menu_item.vue'
import Input from '~/components/ui/input.vue'
import Card from '~/components/ui/card.vue'
import Status from '~/components/ui/status.vue'
import { Button } from '~/components/ui/button'
import { Form, Link } from '@adonisjs/inertia/vue'
import { Head, router, usePage } from '@inertiajs/vue3'
import {
  ChevronRight,
  House,
  LogOut,
  MonitorOff,
  MonitorSmartphone,
  Pencil,
  Plus,
  Trash2,
  UserRound,
  UserRoundCog,
} from 'lucide-vue-next'
import { nextTick, ref } from 'vue'
import { jsonRequest } from '~/composables/json_request'
import AdminAction from '~/components/admin_action.vue'
import ManagerList from '~/components/manager_list.vue'
import type { AdminNavigation, ManagerChoice, ManagerEntry } from '~/types'
import AppLayout from '~/layouts/app_layout.vue'

type Device = {
  id: string
  name: string
  actionLabel: string
  added: string
  lastUsed: string | null
  updateUrl: string
  deleteUrl: string
}
type DeviceLink = { address: string; code: string; qr: { size: number; path: string } }
type Action = 'add' | 'rename' | 'rename_person' | 'remove' | 'disconnect'

const props = defineProps<{
  brand: string
  brandInitial: string
  title: string
  name: string
  homeLabel: string
  homeUrl: string
  meUrl: string
  navigationLabel: string
  skipLabel: string
  logoutLabel: string
  adminNavigation?: AdminNavigation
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

const dialog = ref<InstanceType<typeof DialogContent>>()
const dialogTitle = ref<InstanceType<typeof DialogTitle>>()
const nameInput = ref<InstanceType<typeof Input>>()
const cancelButton = ref<InstanceType<typeof Button>>()
const submitButton = ref<InstanceType<typeof Button>>()
const linkTarget = ref<HTMLElement>()
const devicesHeading = ref<HTMLHeadingElement>()
const action = ref<Action>('add')
const device = ref<Device>()
const deviceName = ref('')
const busy = ref(false)
const error = ref('')
const status = ref('')
const managerStatus = ref('')
const managedPeopleStatus = ref('')
const link = ref<DeviceLink>()
let opening: { opener: HTMLElement } | undefined

async function open(opener: HTMLElement, nextAction: Action, target?: Device) {
  if (dialog.value?.element?.open) return
  const nextOpening = { opener }
  cleanUpClosedDialog()
  opening = nextOpening
  action.value = nextAction
  device.value = target
  deviceName.value = nextAction === 'rename_person' ? props.name : (target?.name ?? '')
  status.value = ''
  await nextTick()
  if (opening !== nextOpening) return
  dialog.value?.show()
  if (nextAction === 'rename' || nextAction === 'rename_person') nameInput.value?.$el.focus()
  else if (nextAction === 'add') {
    dialogTitle.value?.$el.focus()
    void submit()
  } else cancelButton.value?.$el.focus()
}

function openDeviceAction(triggerId: string, nextAction: 'rename' | 'remove', target: Device) {
  const trigger = document.getElementById(triggerId)
  if (!trigger) return
  trigger.focus()
  void open(trigger, nextAction, target)
}

function restoreLostFocus(opener: HTMLElement) {
  const focused = document.activeElement
  if (
    dialog.value?.element?.open ||
    (focused?.isConnected &&
      focused !== document.body &&
      !focused.matches(':disabled, [aria-disabled=true]'))
  )
    return
  if (opener.isConnected && !opener.matches(':disabled, [aria-disabled=true]')) opener.focus()
  else devicesHeading.value?.focus()
}

function cleanUpClosedDialog() {
  if (dialog.value?.element?.open || !opening) return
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
  if (!submitted || !dialog.value?.element?.open || busy.value) return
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
  const isCurrent = () => opening === submitted && dialog.value?.element?.open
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
    } else if (dialog.value?.element?.isConnected) {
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
        if (isCurrent() && !dialog.value?.element?.contains(document.activeElement)) {
          ;(submitButton.value ?? cancelButton.value)?.$el.focus()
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
    :brand="brand"
    :brand-initial="brandInitial"
    :admin-navigation="adminNavigation"
    :navigation-label="navigationLabel"
    :skip-label="skipLabel"
    :items="[
      { href: homeUrl, label: homeLabel, icon: House },
      { href: meUrl, label: title, icon: UserRound, current: true },
    ]"
  >
    <div class="me-page">
      <div class="account-identity">
        <p class="identity-name">{{ props.name }}</p>
        <Button
          variant="ghost"
          size="icon"
          type="button"
          :aria-label="labels.rename_person"
          @click="open($event.currentTarget as HTMLElement, 'rename_person')"
        >
          <Pencil aria-hidden="true" />
        </Button>
      </div>
      <Link
        v-if="adminNavigation"
        class="account-admin-link admin-row-link ui-card"
        :aria-label="adminNavigation.label"
        aria-describedby="admin-entry-description"
        :href="adminNavigation.people.href"
      >
        <UserRoundCog class="row-icon" aria-hidden="true" />
        <span class="row-label">
          {{ adminNavigation.label }}
          <small id="admin-entry-description" class="row-description">{{
            adminNavigation.subtitle
          }}</small>
        </span>
        <ChevronRight class="row-arrow" aria-hidden="true" />
      </Link>
      <Status v-model="status" />
      <section class="device-fields" aria-labelledby="devices-heading">
        <div class="section-header">
          <h2 id="devices-heading" ref="devicesHeading" tabindex="-1">{{ labels.devices }}</h2>
          <Button
            :aria-label="labels.add"
            variant="ghost"
            type="button"
            @click="open($event.currentTarget as HTMLElement, 'add')"
          >
            <Plus aria-hidden="true" />{{ labels.add_short }}
          </Button>
        </div>
        <p v-if="!devices.length" class="section-help">{{ labels.empty }}</p>
        <Card as="ul" class="device-list">
          <li v-for="item in devices" :key="item.id" class="device-card">
            <div class="device-row">
              <MonitorSmartphone class="row-icon" aria-hidden="true" />
              <div>
                <h3>{{ item.name }}</h3>
                <dl>
                  <div v-if="item.lastUsed">
                    <dt>{{ labels.last_used }}</dt>
                    <dd>{{ item.lastUsed }}</dd>
                  </div>
                  <div v-else>
                    <dt class="sr-only">{{ labels.last_used }}</dt>
                    <dd>{{ labels.never_used }}</dd>
                  </div>
                  <div>
                    <dt>{{ labels.added_on }}</dt>
                    <dd>{{ item.added }}</dd>
                  </div>
                </dl>
              </div>
              <ActionMenu
                :key="devices.length === 1 ? 'last' : 'multiple'"
                v-slot="{ triggerId }"
                :label="item.actionLabel"
              >
                <DropdownMenuItem @select="openDeviceAction(triggerId, 'rename', item)">
                  <Pencil aria-hidden="true" />{{ labels.rename }}
                  <span class="sr-only">{{ item.name }}</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  destructive
                  :disabled="devices.length === 1"
                  @select="openDeviceAction(triggerId, 'remove', item)"
                >
                  <Trash2 aria-hidden="true" />{{ labels.remove }}
                  <span class="sr-only">{{ item.name }}</span>
                </DropdownMenuItem>
              </ActionMenu>
            </div>
            <p v-if="devices.length === 1" class="section-help">{{ labels.last_device }}</p>
          </li>
          <li>
            <button
              type="button"
              class="admin-row-link"
              @click="open($event.currentTarget as HTMLElement, 'disconnect')"
            >
              <MonitorOff class="row-icon" aria-hidden="true" />
              <span class="row-label">{{ labels.disconnect }}</span>
              <ChevronRight class="row-arrow" aria-hidden="true" />
            </button>
          </li>
        </Card>
      </section>
      <section class="device-fields" aria-labelledby="my-managers">
        <div class="section-header">
          <h2 id="my-managers" tabindex="-1">{{ managerLabels.my_managers }}</h2>
          <AdminAction
            v-if="managerChoices.length"
            :title="managerLabels.add!"
            :icon="Plus"
            :button-label="labels.add_short"
            :short-submit-label="labels.add_short"
            :aria-label="managerLabels.add"
            :labels="labels"
            method="POST"
            :url="managerStoreUrl"
            quiet
            field="select"
            :choices="managerChoices"
            :help="managerLabels.add_help"
            focus-target="my-managers"
            :announce="(message) => (managerStatus = message)"
          />
        </div>
        <Status v-model="managerStatus" :role="undefined" aria-live="polite" />
        <p class="section-help">{{ managerLabels.capabilities }}</p>
        <ManagerList
          :people="managers"
          :action-label="labels.remove!"
          :labels="labels"
          :empty="managerLabels.empty!"
          :help="managerLabels.remove_help!"
          focus-target="my-managers"
          :announce="(message) => (managerStatus = message)"
        />
        <p v-if="!managerChoices.length">{{ managerLabels.no_choices }}</p>
      </section>
      <section class="device-fields" aria-labelledby="managed-people">
        <h2 id="managed-people" tabindex="-1">{{ managerLabels.managed_people }}</h2>
        <Status v-model="managedPeopleStatus" :role="undefined" aria-live="polite" />
        <ManagerList
          :people="managedPeople"
          :action-label="managerLabels.resign_short!"
          :labels="labels"
          :empty="managerLabels.empty_managed!"
          :help="managerLabels.resign_help!"
          focus-target="managed-people"
          :announce="(message) => (managedPeopleStatus = message)"
        />
      </section>

      <p v-if="usePage().flash.error" role="alert">{{ usePage().flash.error }}</p>
      <Form v-slot="{ processing }" route="sessions.destroy">
        <Button variant="secondary" type="submit" :disabled="processing" :aria-busy="processing">
          <LogOut aria-hidden="true" />{{ processing ? labels.busy : logoutLabel }}
        </Button>
      </Form>
    </div>

    <DialogContent
      id="device-dialog"
      ref="dialog"
      :aria-describedby="undefined"
      :busy="busy"
      :close-label="labels.close!"
      @close="cleanUpClosedDialog"
    >
      <form class="device-fields" @submit.prevent="submit">
        <DialogTitle ref="dialogTitle" tabindex="-1">{{ labels[action] }}</DialogTitle>
        <p class="device-status" role="status">{{ busy ? labels.busy : '' }}</p>
        <p class="device-status" role="alert">{{ error }}</p>
        <template v-if="link">
          <p ref="linkTarget" tabindex="-1" class="device-link-details">{{ labels.scan }}</p>
          <svg
            class="device-qr"
            role="img"
            :aria-label="labels.qr"
            :viewBox="`0 0 ${link.qr.size} ${link.qr.size}`"
          >
            <path :d="link.qr.path" />
          </svg>
          <p class="device-link-details">
            {{ labels.enter_code }}<br />
            {{ labels.address }} <a :href="link.address">{{ link.address }}</a>
          </p>
          <p class="device-link-details">
            {{ labels.code }} <code class="device-code">{{ link.code }}</code>
          </p>
          <p class="device-link-details">{{ labels.expires }}</p>
        </template>
        <div v-else-if="action === 'rename' || action === 'rename_person'" class="panel-field">
          <label for="device-name">{{
            action === 'rename_person' ? labels.name : labels.device_name
          }}</label>
          <Input id="device-name" ref="nameInput" v-model="deviceName" required :readonly="busy" />
        </div>
        <template v-else-if="action === 'remove'">
          <p>
            <bdi>{{ device?.name }}</bdi>
          </p>
          <p>{{ labels.remove_help }}</p>
        </template>
        <p v-else-if="action === 'disconnect'">{{ labels.disconnect_help }}</p>
        <div v-if="!link" class="device-actions panel-footer">
          <Button
            ref="cancelButton"
            variant="secondary"
            type="button"
            :disabled="busy"
            @click="close()"
          >
            {{ labels.cancel }}
          </Button>
          <Button
            v-if="action !== 'add' || error"
            ref="submitButton"
            :variant="action === 'remove' || action === 'disconnect' ? 'destructive' : 'default'"
            type="submit"
            :disabled="busy"
            :aria-busy="busy"
          >
            {{ busy ? labels.busy : action === 'rename_person' ? labels.save : labels[action] }}
          </Button>
        </div>
      </form>
    </DialogContent>
  </AppLayout>
</template>

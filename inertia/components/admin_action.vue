<script setup lang="ts">
import type { Component } from 'vue'
import { Copy, Share2, UsersRound } from 'lucide-vue-next'
import { Link } from '@adonisjs/inertia/vue'
import { router } from '@inertiajs/vue3'
import { nextTick, onMounted, onUnmounted, ref, useId, watch } from 'vue'
import { Button } from '~/components/ui/button'
import DialogContent from '~/components/ui/dialog/dialog_content.vue'
import DialogTitle from '~/components/ui/dialog/dialog_title.vue'
import AvatarChoices from '~/components/avatar_choices.vue'
import PersonAvatar from '~/components/person_avatar.vue'
import { avatarColors, avatarShapes } from '~/avatar_palette'
import type { AvatarLabels, NeutralView, PersonAppearance } from '~/types'
import Input from '~/components/ui/input.vue'
import Status from '~/components/ui/status.vue'
import { failureText, jsonRequest } from '~/composables/json_request'

const props = defineProps<{
  title: string
  labels: Record<string, string>
  method: 'POST' | 'PUT' | 'DELETE'
  url: string
  /** What the action sends whatever is typed. */
  body?: Record<string, unknown>
  field?: 'name' | 'exact' | 'profile' | 'list'
  choiceField?: 'personIds' | 'groupIds'
  avatar?: PersonAppearance
  avatarLabels?: AvatarLabels
  iconOnly?: boolean
  initial?: string
  choices?: Array<{ id: string; name: string } & Partial<PersonAppearance>>
  focusTarget?: string
  announce?: (message: string) => void
  groups?: Array<{ id: string; name: string }>
  selectedGroups?: string[]
  occasionOn?: string | null
  personId?: string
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
  /** Where a success without address leads, when this page goes with what is removed. */
  leadsTo?: string
  /** Its message tells of a Secret: a page in the neutral view does not show it. */
  secret?: boolean
}>()

const uid = useId()
const dialog = ref<InstanceType<typeof DialogContent>>()
let opener: HTMLElement | null = null
const choiceList = ref<HTMLFieldSetElement>()
const firstChoice = () =>
  choiceList.value?.querySelector<HTMLInputElement>('input[type="checkbox"]')
const nameInput = ref<InstanceType<typeof Input>>()
const cancel = ref<InstanceType<typeof Button>>()
const heading = ref<InstanceType<typeof DialogTitle>>()
const linkField = ref<InstanceType<typeof Input>>()
const value = ref('')
const occasion = ref('')
const color = ref<PersonAppearance['color']>(avatarColors[0])
const shape = ref<PersonAppearance['shape']>(avatarShapes[0])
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
  else focusFallback(props.focusTarget)
}

/** The target can go too, with the Wish it names. */
function focusFallback(target = '') {
  const next = document.getElementById(target) ?? document.getElementById('main-content')
  next?.focus()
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
  value.value = props.avatar?.name ?? props.initial ?? ''
  if (props.avatar) ({ color: color.value, shape: shape.value } = props.avatar)
  occasion.value = props.occasionOn ?? ''
  selected.value = [...(props.selectedGroups ?? [])]
  matches.value = []
  setStatus('')
  await nextTick()
  if (current !== opening) return
  dialog.value?.show()
  if (props.field || props.choiceField) (nameInput.value?.$el ?? firstChoice())?.focus()
  else if (props.linkKind === 'invitation') {
    heading.value?.$el.focus()
    void submit()
  } else cancel.value?.$el.focus()
}

defineExpose({ open })

async function submit() {
  if (busy.value || !dialog.value?.element?.open || (props.choiceField && !selected.value.length))
    return
  const current = opening
  const stillOpen = () => current === opening && dialog.value?.element?.open
  busy.value = true
  error.value = ''
  const body: Record<string, unknown> = { ...props.body }
  if (props.field === 'name' || props.field === 'exact') body.name = value.value
  if (props.field === 'profile')
    Object.assign(body, { name: value.value, color: color.value, shape: shape.value })
  if (props.choiceField) body[props.choiceField] = selected.value
  if (props.field === 'list')
    Object.assign(body, {
      personId: props.personId,
      name: value.value,
      occasionOn: occasion.value || null,
      groupIds: selected.value,
    })
  else if (props.groups)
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
    } else if (result.href ?? props.leadsTo) {
      if (!stillOpen() && props.method !== 'DELETE') {
        setStatus(result.message ?? props.labels.done)
        router.reload()
        return
      }
      if (stillOpen()) close()
      router.visit(result.href ?? props.leadsTo, {
        onSuccess: async ({ props: next }) => {
          const { active } = (next.neutral ?? {}) as Partial<NeutralView>
          if (result.message && !(props.secret && active)) router.flash('success', result.message)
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
          if (document.activeElement === document.body) focusFallback(focusTarget)
        },
      })
    }
  } catch (reason) {
    if (stillOpen()) error.value = failureText(reason, props.labels.failure!)
  } finally {
    if (stillOpen()) {
      busy.value = false
      await nextTick()
      if (stillOpen() && link.value) linkField.value?.$el.focus()
      else if (stillOpen() && !dialog.value?.element?.contains(document.activeElement)) {
        ;(nameInput.value?.$el ?? firstChoice() ?? cancel.value?.$el)?.focus()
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
    :aria-label="ariaLabel ?? (shortLabel || iconOnly ? title : undefined)"
    :size="iconOnly ? 'icon' : undefined"
    type="button"
    @click="open($event.currentTarget as HTMLElement)"
  >
    <component :is="icon" v-if="icon" aria-hidden="true" />
    <template v-if="shortLabel">
      <span class="mobile-label">{{ shortLabel }}</span>
      <span class="desktop-label">{{ buttonLabel ?? title }}</span>
    </template>
    <template v-else-if="!iconOnly">{{ buttonLabel ?? title }}</template>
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
        <div v-if="field === 'profile'" class="avatar-preview">
          <PersonAvatar :name="value" :color="color" :shape="shape" />
        </div>
        <p v-if="help && !choiceField">{{ help }}</p>
        <div v-if="field" class="panel-field">
          <label :for="`${uid}-name`">{{
            field === 'exact' ? labels.exact_name : labels.name
          }}</label>
          <Input
            :id="`${uid}-name`"
            ref="nameInput"
            v-model="value"
            :placeholder="labels.name_placeholder"
            :readonly="busy"
            required
          />
        </div>
        <div v-if="field === 'list'" class="panel-field">
          <label :for="`${uid}-occasion`">{{ labels.occasion }}</label>
          <Input :id="`${uid}-occasion`" v-model="occasion" type="date" :readonly="busy" />
        </div>
        <AvatarChoices
          v-if="field === 'profile' && avatarLabels"
          v-model:color="color"
          v-model:shape="shape"
          :labels="avatarLabels"
          :disabled="busy"
        />
        <fieldset v-if="choiceField" ref="choiceList" :disabled="busy" class="choice-list">
          <legend class="sr-only">
            {{ labels[choiceField === 'groupIds' ? 'groups' : 'people'] ?? title }}
          </legend>
          <label v-for="choice in choices" :key="choice.id" class="admin-choice">
            <input v-model="selected" type="checkbox" :value="choice.id" />
            <PersonAvatar
              v-if="choice.color && choice.shape"
              :name="choice.name"
              :color="choice.color"
              :shape="choice.shape"
            />
            <UsersRound v-else aria-hidden="true" class="row-icon" />
            <bdi>{{ choice.name }}</bdi>
          </label>
        </fieldset>
        <p v-if="help && choiceField" class="section-help">{{ help }}</p>
        <fieldset v-if="groups?.length" :disabled="busy">
          <legend>{{ labels.groups }}</legend>
          <label v-for="group in groups" :key="group.id" class="admin-choice">
            <input v-model="selected" type="checkbox" :value="group.id" />
            <UsersRound aria-hidden="true" class="row-icon" />
            <bdi>{{ group.name }}</bdi>
          </label>
        </fieldset>
        <p v-if="field === 'list'" class="list-form-help">{{ labels.groups_help }}</p>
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
            !choiceField && shortSubmitLabel && !busy && !matches.length
              ? (submitLabel ?? title)
              : undefined
          "
          :disabled="busy || Boolean(choiceField && !selected.length)"
        >
          {{
            busy
              ? labels.busy
              : matches.length
                ? labels.create_anyway
                : choiceField
                  ? labels.add_count?.replace('{count}', String(selected.length))
                  : (shortSubmitLabel ?? submitLabel ?? title)
          }}
        </Button>
      </div>
    </form>
  </DialogContent>
</template>

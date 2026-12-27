<script setup lang="ts">
import { router } from '@inertiajs/vue3'
import { Copy } from 'lucide-vue-next'
import { nextTick, onMounted, onUnmounted, ref } from 'vue'
import { Button } from '~/components/ui/button'
import DialogContent from '~/components/ui/dialog/dialog_content.vue'
import DialogTitle from '~/components/ui/dialog/dialog_title.vue'
import { failureText, jsonRequest, NetworkError } from '~/composables/json_request'
import type { ShareLink } from '~/types'

/** Creates, shows again and turns off the sharing link of a List, without leaving the panel. */
const props = defineProps<{ share: ShareLink; labels: Record<string, string> }>()
const dialog = ref<InstanceType<typeof DialogContent>>()
const title = ref<InstanceType<typeof DialogTitle>>()
const main = ref<InstanceType<typeof Button>>()
const revoke = ref<InstanceType<typeof Button>>()
const confirming = ref(false)
const busy = ref(false)
const status = ref('')
const error = ref('')
let opener: HTMLElement | null = null

async function open(trigger: HTMLElement | null) {
  opener = trigger
  confirming.value = false
  status.value = ''
  error.value = ''
  await nextTick()
  dialog.value?.show()
  title.value?.$el.focus()
}

/** Asks before the link is turned off, or gives the panel back. */
async function confirm(asked: boolean) {
  if (busy.value) return
  confirming.value = asked
  status.value = ''
  error.value = ''
  await nextTick()
  const next = asked ? title.value : revoke.value
  next?.$el.focus()
}

function onClose() {
  const focused = document.activeElement
  if (focused && focused !== document.body && !dialog.value?.element?.contains(focused)) return
  opener?.focus()
}

function onPageHide() {
  dialog.value?.close()
}
onMounted(() => window.addEventListener('pagehide', onPageHide))
onUnmounted(() => window.removeEventListener('pagehide', onPageHide))

async function change(method: 'POST' | 'DELETE') {
  if (busy.value) return
  busy.value = true
  status.value = ''
  error.value = ''
  try {
    const response = await jsonRequest(method, props.share.url)
    if (response.redirected) return window.location.assign(response.url)
    const { message } = await response.json()
    if (!response.ok) error.value = message ?? props.labels.failure
    else {
      let shown = false
      await new Promise<void>((resolve, reject) => {
        router.reload({
          onSuccess: () => (shown = true),
          onNetworkError: () => {
            reject(new NetworkError())
            return false
          },
          onFinish: () => resolve(),
        })
      })
      if (shown) {
        status.value = message
        confirming.value = false
      } else error.value = props.labels.failure!
    }
  } catch (cause) {
    error.value = failureText(cause, props.labels.failure!)
  }
  busy.value = false
  await nextTick()
  if (dialog.value?.element?.open && !confirming.value) main.value?.$el.focus()
}

async function copy() {
  status.value = ''
  error.value = ''
  try {
    await navigator.clipboard.writeText(props.share.link!)
    status.value = props.share.copied
  } catch {
    error.value = props.labels.failure!
  }
}

defineExpose({ open })
</script>

<template>
  <DialogContent
    ref="dialog"
    :aria-describedby="undefined"
    :close-label="labels.close!"
    @close="onClose"
  >
    <div class="device-fields">
      <DialogTitle ref="title" tabindex="-1">
        {{ confirming ? share.revokeTitle : share.title }}
      </DialogTitle>
      <p>{{ confirming ? share.revokeHelp : share.help }}</p>
      <a v-if="share.link && !confirming" class="linkbox" :href="share.link">{{ share.link }}</a>
      <!-- Above the buttons: with a large text, what was just done would be said out of sight. -->
      <p class="device-status" role="status">{{ busy ? labels.busy : status }}</p>
      <p class="device-status" role="alert">{{ error }}</p>
      <div v-if="confirming" class="device-actions panel-footer">
        <Button type="button" variant="secondary" :aria-disabled="busy" @click="confirm(false)">
          {{ labels.cancel }}
        </Button>
        <Button type="button" variant="destructive" :aria-disabled="busy" @click="change('DELETE')">
          {{ share.revoke }}
        </Button>
      </div>
      <template v-else-if="share.link">
        <Button ref="main" type="button" @click="copy">
          <Copy aria-hidden="true" />{{ share.copy }}
        </Button>
        <Button
          ref="revoke"
          type="button"
          variant="secondary"
          :aria-disabled="busy"
          @click="confirm(true)"
        >
          {{ share.revoke }}
        </Button>
      </template>
      <Button v-else ref="main" type="button" :aria-disabled="busy" @click="change('POST')">
        {{ share.create }}
      </Button>
    </div>
  </DialogContent>
</template>

<script setup lang="ts">
import { router } from '@inertiajs/vue3'
import { Copy } from 'lucide-vue-next'
import { nextTick, onMounted, onUnmounted, ref } from 'vue'
import { Button } from '~/components/ui/button'
import DialogContent from '~/components/ui/dialog/dialog_content.vue'
import DialogTitle from '~/components/ui/dialog/dialog_title.vue'
import { jsonRequest } from '~/composables/json_request'
import type { ShareLink } from '~/types'

/** Creates, shows again and turns off the sharing link of a List, without leaving the panel. */
const props = defineProps<{ share: ShareLink; labels: Record<string, string> }>()
const dialog = ref<InstanceType<typeof DialogContent>>()
const main = ref<InstanceType<typeof Button>>()
const busy = ref(false)
const status = ref('')
const error = ref('')
let opener: HTMLElement | null = null

async function open(trigger: HTMLElement | null) {
  opener = trigger
  status.value = ''
  error.value = ''
  await nextTick()
  dialog.value?.show()
  main.value?.$el.focus()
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
      await new Promise<void>((resolve) => {
        router.reload({
          onSuccess: () => (shown = true),
          onNetworkError: () => false,
          onFinish: () => resolve(),
        })
      })
      if (shown) status.value = message
      else error.value = props.labels.failure!
    }
  } catch {
    error.value = props.labels.failure!
  }
  busy.value = false
  await nextTick()
  if (dialog.value?.element?.open) main.value?.$el.focus()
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
      <DialogTitle tabindex="-1">{{ share.title }}</DialogTitle>
      <p class="device-status" role="status">{{ busy ? labels.busy : status }}</p>
      <p class="device-status" role="alert">{{ error }}</p>
      <p>{{ share.help }}</p>
      <template v-if="share.link">
        <a class="linkbox" :href="share.link">{{ share.link }}</a>
        <Button ref="main" type="button" @click="copy">
          <Copy aria-hidden="true" />{{ share.copy }}
        </Button>
        <Button type="button" variant="secondary" :aria-disabled="busy" @click="change('DELETE')">
          {{ share.revoke }}
        </Button>
      </template>
      <Button v-else ref="main" type="button" :aria-disabled="busy" @click="change('POST')">
        {{ share.create }}
      </Button>
    </div>
  </DialogContent>
</template>

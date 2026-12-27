<script setup lang="ts">
import { router, usePage } from '@inertiajs/vue3'
import { DialogDescription } from 'reka-ui'
import { nextTick, onMounted, onUnmounted, ref } from 'vue'
import { Button } from '~/components/ui/button'
import DialogContent from '~/components/ui/dialog/dialog_content.vue'
import DialogTitle from '~/components/ui/dialog/dialog_title.vue'
import type { NeutralView } from '~/types'

/** Asks before the Secrets of a List go away, and before they come back. */
const props = defineProps<{
  neutral: NeutralView
  labels: Record<string, string>
  announce: (message: string) => void
}>()
const page = usePage()
const dialog = ref<InstanceType<typeof DialogContent>>()
const cancel = ref<InstanceType<typeof Button>>()
const busy = ref(false)
let opener: HTMLElement | null = null

async function open(trigger: HTMLElement | null) {
  opener = trigger
  props.announce('')
  await nextTick()
  dialog.value?.show()
  cancel.value?.$el.focus()
}

function close() {
  dialog.value?.close()
  onClose()
}

function onClose() {
  if (dialog.value?.element?.open) return
  const focused = document.activeElement
  if (focused && focused !== document.body && !dialog.value?.element?.contains(focused)) return
  if (opener?.isConnected) opener.focus()
  else {
    // One view opens the panel from the menu, the other from the banner. A Wish only has the latter.
    const other = '.secrecy-banner button, .list-header .action-menu-trigger'
    const next = document.querySelector<HTMLElement>(other)
    ;(next ?? document.getElementById('main-content'))?.focus()
  }
}

/** The page replaces this one, so that « Précédent » does not come back to it. */
function confirm() {
  if (busy.value) return
  const { url, leaveUrl, done } = props.neutral
  let changed = false
  let failure = props.labels.failure!
  busy.value = true
  router.visit(leaveUrl ?? url, {
    // Only an action leaves the neutral view, and the server then leads to the ordinary page.
    ...(leaveUrl && { method: 'delete', data: { page: url } }),
    replace: true,
    preserveState: true,
    // Said below: the page stays as it is.
    onNetworkError: () => {
      failure = page.props.networkFailure
      return false
    },
    onSuccess: () => (changed = true),
    onFinish: async () => {
      busy.value = false
      await nextTick()
      if (dialog.value?.element?.open) close()
      props.announce(changed ? done : failure)
    },
  })
}

function onPageHide() {
  if (dialog.value?.element?.open) close()
}

onMounted(() => window.addEventListener('pagehide', onPageHide))
onUnmounted(() => window.removeEventListener('pagehide', onPageHide))

defineExpose({ open })
</script>

<template>
  <DialogContent ref="dialog" :busy="busy" :close-label="labels.close!" @close="onClose">
    <form class="device-fields" @submit.prevent="confirm">
      <DialogTitle tabindex="-1">{{ neutral.title }}</DialogTitle>
      <p class="device-status" role="status">{{ busy ? labels.busy : '' }}</p>
      <DialogDescription as="p">{{ neutral.help }}</DialogDescription>
      <div class="device-actions panel-footer">
        <Button ref="cancel" variant="secondary" type="button" :disabled="busy" @click="close">
          {{ labels.cancel }}
        </Button>
        <Button type="submit" :aria-busy="busy" :aria-disabled="busy">
          {{ busy ? labels.busy : neutral.action }}
        </Button>
      </div>
    </form>
  </DialogContent>
</template>

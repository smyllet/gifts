<script setup lang="ts">
import { X } from 'lucide-vue-next'
import { Button } from '~/components/ui/button'
import { DialogContent, DialogPortal } from 'reka-ui'
import { ref } from 'vue'
import Dialog from './dialog.vue'

defineOptions({ inheritAttrs: false })
defineProps<{ busy?: boolean; closeLabel: string }>()
const emit = defineEmits<{ close: [] }>()
const element = ref<HTMLDialogElement>()
const open = ref(false)

function show() {
  element.value?.showModal()
  open.value = Boolean(element.value?.open)
}

function close() {
  element.value?.close()
  open.value = false
}

function onClose() {
  if (element.value?.open) return
  open.value = false
  emit('close')
}

/** From one end of the panel to the other, the focus trap moves the focus without scrolling. */
function keepInSight({ target }: FocusEvent) {
  const focused = target as HTMLElement
  if (focused.matches(':focus-visible')) focused.scrollIntoView({ block: 'nearest' })
}

defineExpose({ element, show, close })
</script>

<template>
  <Dialog v-model:open="open" :modal="false">
    <DialogPortal>
      <DialogContent
        as-child
        force-mount
        @open-auto-focus.prevent
        @close-auto-focus.prevent
        @escape-key-down.prevent="!busy && close()"
        @interact-outside.prevent
      >
        <dialog
          v-bind="$attrs"
          ref="element"
          data-slot="dialog-content"
          class="device-dialog"
          aria-modal="true"
          @cancel.prevent="!busy && close()"
          @close="onClose"
          @focusin="keepInSight"
         
        >
          <Button
            type="button"
            size="icon"
            variant="ghost"
            class="panel-close"
            :disabled="busy"
            :aria-label="closeLabel"
            @click="close"
          >
            <X aria-hidden="true" />
          </Button>
          <slot />
        </dialog>
      </DialogContent>
    </DialogPortal>
  </Dialog>
</template>

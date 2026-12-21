import { usePage } from '@inertiajs/vue3'
import { ref, watch } from 'vue'

/** The status line of a page, fed by the message of the action that led to it. */
export function useFlashStatus() {
  const page = usePage()
  const status = ref('')
  watch(
    () => page.flash.success,
    (message) => (status.value = message ?? '')
  )
  return status
}

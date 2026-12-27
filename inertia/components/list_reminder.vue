<script setup lang="ts">
import { router } from '@inertiajs/vue3'
import { CalendarCheck, X } from 'lucide-vue-next'
import { nextTick, ref } from 'vue'
import { Button } from '~/components/ui/button'
import Card from '~/components/ui/card.vue'
import { failureText, jsonRequest } from '~/composables/json_request'
import type { ListReminder } from '~/types'

/** After the occasion, until someone dismisses it. */
const props = defineProps<{
  reminder: ListReminder
  labels: Record<string, string>
  announce: (message: string) => void
}>()
const busy = ref(false)

async function dismiss() {
  if (busy.value) return
  busy.value = true
  props.announce('')
  try {
    const response = await jsonRequest('PUT', props.reminder.url)
    if (response.redirected) return window.location.assign(response.url)
    const result = await response.json()
    props.announce(result.message ?? props.labels.failure)
    // The button goes with the reminder.
    if (response.ok)
      router.reload({
        onSuccess: async () => {
          await nextTick()
          if (document.activeElement === document.body)
            document.getElementById('main-content')?.focus()
        },
      })
  } catch (reason) {
    props.announce(failureText(reason, props.labels.failure!))
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <Card class="list-reminder">
    <CalendarCheck aria-hidden="true" />
    <div class="list-reminder-text">
      <p class="list-reminder-title">{{ reminder.title }}</p>
      <p>{{ reminder.text }}</p>
    </div>
    <Button
      type="button"
      variant="ghost"
      size="icon"
      :aria-label="labels.reminder_dismiss"
      :aria-disabled="busy"
      @click="dismiss"
    >
      <X aria-hidden="true" />
    </Button>
  </Card>
</template>

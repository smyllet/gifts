<script setup lang="ts">
import { Eye, EyeOff } from 'lucide-vue-next'
import { Button } from '~/components/ui/button'
import type { NeutralView } from '~/types'

/** Says who must not see the page, or that it holds no Secret, with the way in or out. */
defineProps<{ neutral: NeutralView; notice?: string }>()
defineEmits<{ open: [trigger: HTMLElement] }>()
</script>

<template>
  <div class="secrecy-line">
    <div class="secrecy-banner" :class="{ 'is-neutral': neutral.active }">
      <component :is="neutral.active ? Eye : EyeOff" aria-hidden="true" />
      <p>{{ notice ?? neutral.label }}</p>
      <Button
        v-if="neutral.active || neutral.suggested"
        type="button"
        variant="secondary"
        :aria-label="neutral.actionLabel"
        @click="$emit('open', $event.currentTarget as HTMLElement)"
      >
        {{ neutral.action }}
      </Button>
    </div>
  </div>
</template>

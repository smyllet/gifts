<script setup lang="ts">
import { router, usePage } from '@inertiajs/vue3'
import { onMounted, onUnmounted, ref } from 'vue'
import Status from '~/components/ui/status.vue'

/** Says that a link or a button could not reach the network: the page stays as it is. */
const page = usePage()
const message = ref('')
let asked = false
let stop: Array<() => void> = []

onMounted(() => {
  stop = [
    router.on('start', ({ detail: { visit } }) => {
      // A page reloaded after an action has already said what the action did.
      asked = !visit.async
      if (asked) message.value = ''
    }),
    router.on('networkError', (event) => {
      event.preventDefault()
      if (asked) message.value = page.props.networkFailure
    }),
  ]
})
onUnmounted(() => stop.forEach((off) => off()))
</script>

<template>
  <Status v-if="message" v-model="message" class="toast" role="alert" />
</template>

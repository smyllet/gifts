<script setup>
import { onServerPrefetch, watch, watchEffect } from 'vue'

const { phase } = defineProps({ phase: { type: String, required: true } })

function fail() {
  throw new Error('INTERNAL_TEST_DETAIL')
}

if (phase === 'setup') fail()
async function failLater() {
  await new Promise((resolve) => setTimeout(resolve, 5))
  fail()
}
if (phase === 'prefetch') onServerPrefetch(failLater)
if (phase === 'effect' || phase === 'watch') {
  // Vue only waits for work registered with onServerPrefetch. Keep these
  // watchers pending while the page is rendering.
  let finish
  const pending = new Promise((resolve) => {
    finish = resolve
  })
  const callback = () => failLater().finally(finish)
  if (phase === 'effect') watchEffect(callback)
  else watch(() => phase, callback, { immediate: true })
  onServerPrefetch(() => pending)
}
</script>

<template>
  <div>{{ phase === 'template' ? fail() : phase }}</div>
</template>

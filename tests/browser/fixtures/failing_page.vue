<script setup>
const { phase } = defineProps({ phase: { type: String, required: true } })

function fail() {
  throw new Error('INTERNAL_TEST_DETAIL')
}

if (phase === 'setup') fail()
</script>

<template>
  <div>{{ fail() }}</div>
</template>

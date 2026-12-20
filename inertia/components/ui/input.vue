<script setup lang="ts">
const model = defineModel<string>()
</script>

<template>
  <input
    data-slot="input"
    class="ui-input"
    :value="model"
    @input="model = ($event.target as HTMLInputElement).value"
  />
</template>

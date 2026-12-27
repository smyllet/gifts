<script setup lang="ts">
import Card from '~/components/ui/card.vue'
import type { InstallHelp } from '~/types'

/** The styles hide it in the installed app, so that it never shows there, even for a moment. */
defineProps<{ help: InstallHelp }>()
</script>

<template>
  <section class="device-fields install-help" aria-labelledby="install-help">
    <h2 id="install-help">{{ help.title }}</h2>
    <Card>
      <ol>
        <li v-for="step in help.steps" :key="step">{{ step }}</li>
      </ol>
      <p v-if="help.note">{{ help.note }}</p>
    </Card>
  </section>
</template>

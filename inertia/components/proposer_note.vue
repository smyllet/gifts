<script setup lang="ts">
import PersonAvatar from '~/components/person_avatar.vue'
import type { Proposer } from '~/types'

defineProps<{ proposer: Proposer }>()
</script>

<template>
  <p class="proposer-note">
    <PersonAvatar v-if="proposer.person" v-bind="proposer.person" />
    <span class="status-text">{{ proposer.text }}</span>
  </p>
</template>

<script setup lang="ts">
import Input from '~/components/ui/input.vue'
import { Button } from '~/components/ui/button'
import { Head } from '@inertiajs/vue3'
import { nextTick, ref } from 'vue'
import { failureText, reachServer } from '~/composables/json_request'
import GuestLayout from '~/layouts/guest_layout.vue'

const props = defineProps<{
  brand: string
  brandInitial: string
  title: string
  instructions: string
  codeLabel: string
  submitLabel: string
  action: string
}>()
const alert = ref<HTMLElement>()
const error = ref('')

async function submit(event: Event) {
  const form = event.target as HTMLFormElement
  error.value = ''
  try {
    await reachServer(props.action)
    form.submit()
  } catch (reason) {
    error.value = failureText(reason, '')
    await nextTick()
    alert.value?.focus()
  }
}
</script>

<template>
  <Head :title="`${title} - ${brand}`">
    <meta property="og:title" :content="brand" />
  </Head>
  <GuestLayout :brand="brand" :brand-initial="brandInitial">
    <h1 class="page-title">{{ title }}</h1>
    <p>{{ instructions }}</p>
    <form class="device-fields" method="get" :action="action" @submit.prevent="submit">
      <p ref="alert" class="device-status" role="alert" tabindex="-1">{{ error }}</p>
      <label for="device-code">{{ codeLabel }}</label>
      <Input
        id="device-code"
        name="code"
        type="text"
        required
        autocapitalize="characters"
        autocomplete="off"
        spellcheck="false"
        maxlength="80"
      />
      <Button type="submit">{{ submitLabel }}</Button>
    </form>
  </GuestLayout>
</template>

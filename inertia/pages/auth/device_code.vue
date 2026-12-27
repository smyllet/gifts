<script setup lang="ts">
import Input from '~/components/ui/input.vue'
import { Button } from '~/components/ui/button'
import { Head, router, usePage } from '@inertiajs/vue3'
import { nextTick, ref } from 'vue'
import GuestLayout from '~/layouts/guest_layout.vue'

const props = defineProps<{
  brand: string
  brandInitial: string
  title: string
  instructions: string
  codeLabel: string
  submitLabel: string
  failure: string
  action: string
}>()
const alert = ref<HTMLElement>()
const error = ref('')
const page = usePage()

/** The server says why in `message`; a proxy in front of it, for one, does not. */
function messageIn(data: unknown) {
  if (typeof data === 'object' && data && 'message' in data) return String(data.message)
}

async function refuse(message: string) {
  error.value = message
  await nextTick()
  alert.value?.focus()
}

/**
 * The request that carries the code can fail without leaving the page, unlike the form's own
 * navigation. Whatever keeps the next page from being shown ends up here, a script included.
 */
function submit(event: Event) {
  const code = new FormData(event.target as HTMLFormElement).get('code')
  error.value = ''
  router.get(
    props.action,
    { code },
    {
      onNetworkError: () => {
        refuse(page.props.networkFailure)
        return false
      },
      onHttpException: ({ headers, data }) => {
        // A refused code has its own page.
        if (headers['x-inertia']) return
        refuse(messageIn(data) ?? props.failure)
        return false
      },
    }
  )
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

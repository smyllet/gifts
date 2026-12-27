<script setup lang="ts">
import Input from '~/components/ui/input.vue'
import { Button } from '~/components/ui/button'
import { Head, router, usePage } from '@inertiajs/vue3'
import { nextTick, onMounted, ref } from 'vue'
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
const code = ref('')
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

const waitingCode = 'gifts-device-code'

/**
 * After an update of the application, a whole page must be loaded. It is this one: the address of
 * the next one holds the code, and the page of the browser or the offline page would show it. The
 * code waits in the tab, and leaves with the first request of the new page.
 */
async function reload() {
  try {
    await fetch(props.action, { method: 'HEAD', cache: 'no-store' })
  } catch {
    return refuse(page.props.networkFailure)
  }
  try {
    sessionStorage.setItem(waitingCode, code.value)
  } catch {
    return refuse(props.failure)
  }
  window.location.assign(props.action)
}

onMounted(() => {
  let waiting: string | null = null
  try {
    waiting = sessionStorage.getItem(waitingCode)
    sessionStorage.removeItem(waitingCode)
  } catch {
    // Without this storage, no code can be waiting.
  }
  if (!waiting) return
  code.value = waiting
  submit(() => void refuse(props.failure))
})

/**
 * The request that carries the code can fail without leaving the page, unlike the form's own
 * navigation. Whatever keeps the next page from being shown ends up here, a script included.
 */
function submit(onOutdated: () => void) {
  error.value = ''
  const stopFollowing = router.on('location', (leaving) => {
    leaving.preventDefault()
    onOutdated()
  })
  router.get(
    props.action,
    { code: code.value },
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
      onFinish: stopFollowing,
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
    <form class="device-fields" method="get" :action="action" @submit.prevent="submit(reload)">
      <p ref="alert" class="device-status" role="alert" tabindex="-1">{{ error }}</p>
      <label for="device-code">{{ codeLabel }}</label>
      <Input
        id="device-code"
        v-model="code"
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

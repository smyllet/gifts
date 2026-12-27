<script setup lang="ts">
import { Head } from '@inertiajs/vue3'
import { Form } from '@adonisjs/inertia/vue'
import { Button } from '~/components/ui/button'
import GuestLayout from '~/layouts/guest_layout.vue'

/** `invitation_status.edge`, for a visit that comes from a page of the application. */
defineProps<{
  brand: string
  brandInitial: string
  title: string
  pageTitle: string
  instructions: string
  url: string
  label: string
  signsOut: boolean
}>()
</script>

<template>
  <Head :title="`${pageTitle} - ${brand}`">
    <meta property="og:title" :content="brand" />
  </Head>
  <GuestLayout :brand="brand" :brand-initial="brandInitial">
    <h1 class="page-title">{{ title }}</h1>
    <p>{{ instructions }}</p>
    <Form v-if="signsOut" v-slot="{ processing }" route="sessions.destroy">
      <Button class="w-full" type="submit" :disabled="processing" :aria-busy="processing">
        {{ label }}
      </Button>
    </Form>
    <Button v-else as-child
      ><a :href="url">{{ label }}</a></Button
    >
  </GuestLayout>
</template>

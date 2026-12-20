<script setup lang="ts">
import { ScanFace } from 'lucide-vue-next'
import { Head } from '@inertiajs/vue3'
import GuestLayout from '~/layouts/guest_layout.vue'
import InvitationArt from '~/components/invitation_art.vue'
import PasskeyButton from '~/components/passkey_button.vue'

defineProps<{
  title: string
  brand: string
  brandInitial: string
  greeting: string
  initial: string
  intro: string
  noteTitle: string
  note: string
  confirmation: string
  artLabel: string
  optionsUrl: string
  submitUrl: string
  label: string
  busyLabel: string
  failure: string
  alreadyRegistered?: string
  unsupported: string
  copyLabel: string
  copied: string
}>()
</script>

<template>
  <Head :title="`${title} - ${brand}`">
    <meta property="og:title" :content="brand" />
  </Head>
  <GuestLayout :brand="brand" :brand-initial="brandInitial">
    <InvitationArt :label="artLabel" />
    <div class="invite-copy">
      <div class="invite-hello">
        <svg class="invite-avatar" viewBox="0 0 64 64" aria-hidden="true">
          <path
            fill="#9AE5CC"
            d="M32 4c4.3 0 6.8 3.2 10.6 4.7 3.8 1.6 7.8.5 10.6 3.5s1.9 7 3.5 10.8C58.4 26.8 60 28.7 60 32c0 3.3-1.6 5.2-3.3 9-1.6 3.8-.5 7.9-3.5 10.8s-7 1.9-10.6 3.5C38.8 56.8 36.3 60 32 60c-4.3 0-6.8-3.2-10.6-4.7-3.8-1.6-7.8-.5-10.6-3.5S8.9 44.8 7.3 41C5.6 37.2 4 35.3 4 32c0-3.3 1.6-5.2 3.3-9 1.6-3.8.5-7.9 3.5-10.8s7-1.9 10.6-3.5C25.2 7.2 27.7 4 32 4Z"
          />
          <text x="32" y="34" text-anchor="middle" dominant-baseline="central">{{ initial }}</text>
        </svg>
        <h1 class="page-title">{{ greeting }}</h1>
      </div>
      <p>{{ intro }}</p>
    </div>

    <div class="invite-note">
      <ScanFace aria-hidden="true" />
      <p>
        <strong>{{ noteTitle }}</strong> {{ note }}
      </p>
    </div>

    <div class="invite-cta">
      <PasskeyButton
        mode="register"
        v-bind="{
          optionsUrl,
          submitUrl,
          label,
          busyLabel,
          failure,
          alreadyRegistered,
          unsupported,
          copyLabel,
          copied,
        }"
      >
        <p class="invite-footnote">{{ confirmation }}</p>
      </PasskeyButton>
    </div>
  </GuestLayout>
</template>

<script setup lang="ts">
import { ScanFace } from 'lucide-vue-next'
import { Head } from '@inertiajs/vue3'
import GuestLayout from '~/layouts/guest_layout.vue'
import PersonAvatar from '~/components/person_avatar.vue'
import type { PersonAppearance } from '~/types'
import InvitationArt from '~/components/invitation_art.vue'
import PasskeyButton from '~/components/passkey_button.vue'

defineProps<{
  title: string
  brand: string
  brandInitial: string
  greeting: string
  person: PersonAppearance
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
        <PersonAvatar class="invite-avatar" v-bind="person" />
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

<script setup lang="ts">
import { Link } from '@adonisjs/inertia/vue'
import { Head } from '@inertiajs/vue3'
import { ArrowLeft, Gift, Heart, Pencil } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import GiftAction from '~/components/gift_action.vue'
import GiftPanels from '~/components/gift_panels.vue'
import GiftStatus from '~/components/gift_status.vue'
import NeutralPanel from '~/components/neutral_panel.vue'
import PersonAvatar from '~/components/person_avatar.vue'
import ReceivedStatus from '~/components/received_status.vue'
import SecrecyBanner from '~/components/secrecy_banner.vue'
import { Button } from '~/components/ui/button'
import Status from '~/components/ui/status.vue'
import WishMenu from '~/components/wish_menu.vue'
import WishPanels from '~/components/wish_panels.vue'
import WishVisit from '~/components/wish_visit.vue'
import { appShell } from '~/composables/app_shell'
import { useGiftStatus } from '~/composables/gift_status'
import AppLayout from '~/layouts/app_layout.vue'
import type {
  GiftSecrets,
  NeutralView,
  PageShell,
  PersonAppearance,
  WishEdit,
  WishLink,
} from '~/types'

const props = defineProps<
  PageShell & {
    person: PersonAppearance
    manages: boolean
    list: { href: string; name: string }
    id: string
    title: string
    note: string | null
    favorite: boolean
    received: boolean
    price: string | null
    link: WishLink | null
    image: { url: string; width: number; height: number } | null
    variants: Array<{
      name: string
      preferred: boolean
      price: string | null
      link: WishLink | null
      image: string | null
    }>
    edit: WishEdit | null
    secrets: GiftSecrets | null
    neutral: NeutralView | null
    warning: string | null
    imagesUrl: string
    previewUrl: string
    labels: Record<string, string>
    wishLabels: Record<string, string>
  }
>()
const status = ref('')
const announceGift = useGiftStatus(status, props)
const panels = ref<InstanceType<typeof WishPanels>>()
const gifts = ref<InstanceType<typeof GiftPanels>>()
const neutralPanel = ref<InstanceType<typeof NeutralPanel>>()
const gift = computed(() => props.secrets?.wishes[props.id])
const busy = computed(() => Boolean(gift.value && gifts.value?.pending === gift.value))
const hasAction = computed(() =>
  Boolean(
    !props.received &&
    (busy.value || gift.value?.give || (gift.value?.change?.buy && !gift.value.reservation?.bought))
  )
)
</script>

<template>
  <Head :title="`${title} - ${brand}`" />
  <AppLayout
    class="wide-page list-page"
    :class="[`avatar-${person.color}`, { 'has-action': hasAction }]"
    :title="title"
    title-in-content
    v-bind="appShell(props, manages ? 'lists' : 'home')"
  >
    <template #back>
      <Button as-child variant="ghost" class="page-back">
        <Link :href="list.href">
          <ArrowLeft aria-hidden="true" /><bdi>{{ list.name }}</bdi>
        </Link>
      </Button>
    </template>
    <template #actions>
      <WishMenu
        :edit="edit"
        :received="received"
        :wish-labels="wishLabels"
        :gift="gift"
        :gift-labels="secrets?.labels"
        framed
        @edit="panels?.edit(edit!, $event)"
        @favorite="panels?.favorite(edit!)"
        @received="panels?.received(edit!, !received)"
        @remove="panels?.remove(edit!, $event)"
        @gift="(action, trigger) => gifts?.run(action, gift!, trigger)"
      />
    </template>
    <Status v-model="status" class="toast" />
    <SecrecyBanner
      v-if="neutral?.active"
      class="detail-neutral"
      :neutral="neutral"
      @open="neutralPanel?.open($event)"
    />
    <div class="detail">
      <div v-if="image" class="detail-media">
        <img :src="image.url" :width="image.width" :height="image.height" alt="" />
      </div>
      <div v-else class="detail-media is-blank" aria-hidden="true"><Gift /></div>
      <div class="detail-body">
        <div class="detail-header">
          <p class="detail-context">
            <PersonAvatar v-bind="person" /><bdi>{{ list.name }}</bdi>
          </p>
          <span v-if="favorite" class="fav-pill">
            <Heart aria-hidden="true" />{{ wishLabels.favorite }}
          </span>
          <h1 class="page-title">
            <bdi>{{ title }}</bdi>
          </h1>
          <p v-if="price" class="detail-price">{{ price }}</p>
        </div>
        <ReceivedStatus v-if="received" :label="wishLabels.received!" />
        <GiftStatus v-else-if="gift?.reservation" :reservation="gift.reservation" />
        <p v-if="note" class="detail-note">{{ note }}</p>
        <section v-if="variants.length" class="list-group" aria-labelledby="choice">
          <h2 id="choice" class="group-title">{{ wishLabels.choice }}</h2>
          <ul class="variant-list">
            <li v-for="(variant, index) in variants" :key="index" class="variant-card">
              <img
                v-if="variant.image"
                class="variant-photo"
                :src="variant.image"
                alt=""
                loading="lazy"
              />
              <div class="variant-info">
                <h3 class="variant-name">
                  <bdi>{{ variant.name }}</bdi>
                </h3>
                <p v-if="variant.price" class="wish-price">{{ variant.price }}</p>
              </div>
              <span v-if="variant.preferred" class="pref-pill">
                {{ wishLabels.variant_preferred }}
              </span>
              <WishVisit v-if="variant.link" :link="variant.link" :wish-labels="wishLabels" />
            </li>
          </ul>
        </section>
        <div v-if="link || edit" class="detail-links">
          <WishVisit v-if="link" :link="link" :wish-labels="wishLabels" />
          <Button
            v-if="edit"
            type="button"
            variant="secondary"
            @click="panels?.edit(edit, $event.currentTarget as HTMLElement)"
          >
            <Pencil aria-hidden="true" />{{ wishLabels.edit }}
          </Button>
        </div>
        <div v-if="gift && hasAction" class="detail-action">
          <GiftAction
            :gift="gift"
            :busy="busy"
            :busy-label="labels.busy!"
            primary
            @act="(action, trigger) => gifts?.run(action, gift!, trigger)"
          />
        </div>
      </div>
    </div>
    <GiftPanels
      v-if="secrets"
      ref="gifts"
      :secrets="secrets"
      :labels="labels"
      :announce="announceGift"
    />
    <NeutralPanel
      v-if="neutral"
      ref="neutralPanel"
      :neutral="neutral"
      :labels="labels"
      :announce="(message) => (status = message)"
    />
    <WishPanels
      v-if="edit"
      ref="panels"
      :labels="labels"
      :wish-labels="wishLabels"
      :warning="warning"
      :images-url="imagesUrl"
      :preview-url="previewUrl"
      :announce="(message) => (status = message)"
    />
  </AppLayout>
</template>

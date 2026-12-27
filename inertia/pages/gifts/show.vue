<script setup lang="ts">
import { Link } from '@adonisjs/inertia/vue'
import { Head, router } from '@inertiajs/vue3'
import { ArrowLeft, Eye, Gift } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import GiftAction from '~/components/gift_action.vue'
import GiftAlert from '~/components/gift_alert.vue'
import GiftMenu from '~/components/gift_menu.vue'
import GiftPanels from '~/components/gift_panels.vue'
import KeptGiftStatus from '~/components/kept_gift_status.vue'
import PersonAvatar from '~/components/person_avatar.vue'
import { Button } from '~/components/ui/button'
import DropdownMenuItem from '~/components/ui/dropdown-menu/dropdown_menu_item.vue'
import Status from '~/components/ui/status.vue'
import WishVisit from '~/components/wish_visit.vue'
import { appShell } from '~/composables/app_shell'
import { useGiftStatus } from '~/composables/gift_status'
import AppLayout from '~/layouts/app_layout.vue'
import type {
  KeptGift,
  KeptGiftTexts,
  NeutralView,
  PageShell,
  PersonAppearance,
  WishLink,
} from '~/types'

const props = defineProps<
  PageShell & {
    neutral: Pick<NeutralView, 'active'>
    back: { href: string; text: string }
    person: PersonAppearance
    context: string
    moment: string
    gift: KeptGift
    note: string | null
    link: WishLink | null
    image: { url: string; width: number; height: number } | null
    labels: Record<string, string>
    wishLabels: Record<string, string>
    giftLabels: Record<string, string>
    secrets: KeptGiftTexts
  }
>()
const status = ref('')
const announce = useGiftStatus(status, props)
const panels = ref<InstanceType<typeof GiftPanels>>()
const state = computed(() => props.gift.gift)
const busy = computed(() => panels.value?.pending === state.value)
const acknowledging = computed(() => panels.value?.pendingUrl === props.gift.acknowledgeUrl)
const hasAction = computed(() =>
  Boolean(
    (busy.value && !acknowledging.value) ||
    (state.value.change?.buy && !state.value.reservation?.bought)
  )
)
</script>

<template>
  <Head :title="`${gift.title} - ${brand}`" />
  <AppLayout
    class="wide-page list-page"
    :class="[`avatar-${person.color}`, { 'has-action': hasAction }]"
    :title="gift.title"
    title-in-content
    v-bind="appShell(props, 'gifts')"
  >
    <template #back>
      <Button as-child variant="ghost" class="page-back">
        <Link :href="back.href"><ArrowLeft aria-hidden="true" />{{ back.text }}</Link>
      </Button>
    </template>
    <template #actions>
      <GiftMenu
        :label="state.actionsLabel"
        :more="Boolean(gift.origin)"
        :gift="state"
        :gift-labels="secrets.labels"
        :without-release="gift.alerts.some(({ kind }) => kind === 'withdrawn')"
        framed
        @gift="(action, trigger) => panels?.run(action, state, trigger)"
      >
        <DropdownMenuItem v-if="gift.origin" @select="router.visit(gift.origin.href)">
          <Eye aria-hidden="true" />{{ gift.origin.text }}
        </DropdownMenuItem>
      </GiftMenu>
    </template>
    <Status v-model="status" class="toast" />
    <div class="detail">
      <div v-if="image" class="detail-media">
        <img :src="image.url" :width="image.width" :height="image.height" alt="" />
      </div>
      <div v-else class="detail-media is-blank" aria-hidden="true"><Gift /></div>
      <div class="detail-body">
        <div class="detail-header">
          <p class="detail-context">
            <PersonAvatar v-bind="person" /><bdi>{{ context }}</bdi>
          </p>
          <h1 id="gift-title" class="page-title" tabindex="-1">
            <bdi>{{ gift.title }}</bdi>
          </h1>
          <p v-if="gift.price" class="detail-price">{{ gift.price }}</p>
          <p class="gift-meta">{{ moment }}</p>
        </div>
        <GiftAlert
          v-for="alert in gift.alerts"
          :key="alert.kind"
          :alert="alert"
          :gift="state"
          :busy="busy"
          :acknowledging="acknowledging"
          :busy-label="labels.busy!"
          :labels="giftLabels"
          :gift-labels="secrets.labels"
          @act="(action, trigger) => panels?.run(action, state, trigger)"
          @acknowledge="
            (body, trigger) => panels?.send(state, 'POST', gift.acknowledgeUrl, body, trigger)
          "
        />
        <KeptGiftStatus :kept="gift" />
        <p v-if="note" class="detail-note">{{ note }}</p>
        <div v-if="link" class="detail-links">
          <WishVisit :link="link" :wish-labels="wishLabels" />
        </div>
        <div v-if="hasAction" class="detail-action">
          <GiftAction
            :gift="state"
            :busy="busy"
            :busy-label="labels.busy!"
            primary
            @act="(action, trigger) => panels?.run(action, state, trigger)"
          />
        </div>
      </div>
    </div>
    <GiftPanels
      ref="panels"
      :secrets="secrets"
      :labels="labels"
      :announce="announce"
      :leads-to="back.href"
    />
  </AppLayout>
</template>

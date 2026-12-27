<script setup lang="ts">
import { Link } from '@adonisjs/inertia/vue'
import { Head } from '@inertiajs/vue3'
import { ArrowLeft, Gift } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import GiftAction from '~/components/gift_action.vue'
import GiftPanels from '~/components/gift_panels.vue'
import GiftStatus from '~/components/gift_status.vue'
import PersonAvatar from '~/components/person_avatar.vue'
import ProposerNote from '~/components/proposer_note.vue'
import SurpriseMenu from '~/components/surprise_menu.vue'
import SurprisePanels from '~/components/surprise_panels.vue'
import { Button } from '~/components/ui/button'
import Status from '~/components/ui/status.vue'
import WishVisit from '~/components/wish_visit.vue'
import { appShell } from '~/composables/app_shell'
import AppLayout from '~/layouts/app_layout.vue'
import type {
  GiftState,
  GiftTexts,
  NeutralView,
  PageShell,
  PersonAppearance,
  Proposer,
  SurpriseEdit,
  SurpriseRemoval,
  WishLink,
} from '~/types'

const props = defineProps<
  PageShell & {
    neutral: Pick<NeutralView, 'active'>
    person: PersonAppearance
    manages: boolean
    list: { href: string; name: string }
    context: string
    id: string
    title: string
    note: string | null
    price: string | null
    link: WishLink | null
    image: { url: string; width: number; height: number } | null
    proposer: Proposer
    gift: GiftState
    edit: SurpriseEdit | null
    removal: SurpriseRemoval | null
    secrets: GiftTexts
    formHelp: string
    surpriseLabels: Record<string, string>
    imagesUrl: string
    previewUrl: string
    labels: Record<string, string>
    wishLabels: Record<string, string>
  }
>()
const status = ref('')
const panels = ref<InstanceType<typeof SurprisePanels>>()
const gifts = ref<InstanceType<typeof GiftPanels>>()
const busy = computed(() => gifts.value?.pending === props.gift)
const hasAction = computed(() =>
  Boolean(
    busy.value || props.gift.give || (props.gift.change?.buy && !props.gift.reservation?.bought)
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
      <SurpriseMenu
        :gift="gift"
        :edit="edit"
        :removal="removal"
        :labels="surpriseLabels"
        :gift-labels="secrets.labels"
        framed
        @edit="panels?.edit(edit!, $event)"
        @remove="panels?.remove(removal!, $event)"
        @gift="(action, trigger) => gifts?.run(action, gift, trigger)"
      />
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
          <h1 class="page-title">
            <bdi>{{ title }}</bdi>
          </h1>
          <p v-if="price" class="detail-price">{{ price }}</p>
        </div>
        <ProposerNote :proposer="proposer" />
        <GiftStatus v-if="gift.reservation" :reservation="gift.reservation" />
        <p v-if="note" class="detail-note">{{ note }}</p>
        <div v-if="link" class="detail-links">
          <WishVisit :link="link" :wish-labels="wishLabels" />
        </div>
        <div v-if="hasAction" class="detail-action">
          <GiftAction
            :gift="gift"
            :busy="busy"
            :busy-label="labels.busy!"
            primary
            @act="(action, trigger) => gifts?.run(action, gift, trigger)"
          />
        </div>
      </div>
    </div>
    <GiftPanels
      ref="gifts"
      :secrets="secrets"
      :labels="labels"
      :announce="(message) => (status = message)"
    />
    <SurprisePanels
      ref="panels"
      :labels="labels"
      :wish-labels="wishLabels"
      :surprise-labels="surpriseLabels"
      :form-help="formHelp"
      :images-url="imagesUrl"
      :preview-url="previewUrl"
      :announce="(message) => (status = message)"
    />
  </AppLayout>
</template>

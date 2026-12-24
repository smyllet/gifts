<script setup lang="ts">
import { Link } from '@adonisjs/inertia/vue'
import { Head } from '@inertiajs/vue3'
import { ArrowLeft, ArrowUpDown, Eye, EyeOff, Pencil, Plus, Trash2 } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import ActionMenu from '~/components/action_menu.vue'
import AdminAction from '~/components/admin_action.vue'
import GiftAction from '~/components/gift_action.vue'
import GiftPanels from '~/components/gift_panels.vue'
import NeutralPanel from '~/components/neutral_panel.vue'
import PersonAvatar from '~/components/person_avatar.vue'
import SurpriseSection from '~/components/surprise_section.vue'
import { Button } from '~/components/ui/button'
import Card from '~/components/ui/card.vue'
import DropdownMenuItem from '~/components/ui/dropdown-menu/dropdown_menu_item.vue'
import Status from '~/components/ui/status.vue'
import WishCard from '~/components/wish_card.vue'
import WishMenu from '~/components/wish_menu.vue'
import WishOrder from '~/components/wish_order.vue'
import WishPanels from '~/components/wish_panels.vue'
import { appShell } from '~/composables/app_shell'
import { useFlashStatus } from '~/composables/flash_status'
import AppLayout from '~/layouts/app_layout.vue'
import type {
  ListSecrets,
  NeutralView,
  PageShell,
  PersonAppearance,
  WishCard as Wish,
} from '~/types'

const props = defineProps<
  PageShell & {
    person: PersonAppearance
    name: string
    date: string
    countdown: string | null
    own: boolean
    manages: boolean
    owner: string
    sharing: string | null
    edit: {
      url: string
      occasionOn: string | null
      groups: Array<{ id: string; name: string }>
      selectedGroups: string[]
    } | null
    removal: { url: string; title: string } | null
    wishes: Wish[]
    secrets: ListSecrets | null
    neutral: NeutralView | null
    wishActions: { storeUrl: string; orderUrl: string; warning: string | null } | null
    imagesUrl: string
    labels: Record<string, string>
    wishLabels: Record<string, string>
  }
>()
const status = useFlashStatus()
const edition = ref<InstanceType<typeof AdminAction>>()
const deletion = ref<InstanceType<typeof AdminAction>>()
const panels = ref<InstanceType<typeof WishPanels>>()
const gifts = ref<InstanceType<typeof GiftPanels>>()
const neutralPanel = ref<InstanceType<typeof NeutralPanel>>()
const order = ref<InstanceType<typeof WishOrder>>()
const back = computed(() =>
  props.manages
    ? { href: props.myListsUrl, label: props.myListsLabel }
    : { href: props.homeUrl, label: props.homeLabel }
)

/** The answer of a reservation can arrive once the page is neutral. */
function announceGift(message: string) {
  if (props.secrets) status.value = message
}

function menuTrigger(id: string) {
  return document.getElementById(id)
}
</script>

<template>
  <Head :title="`${name} - ${brand}`" />
  <AppLayout
    class="wide-page list-page"
    :class="`avatar-${person.color}`"
    :title="name"
    v-bind="appShell(props, manages ? 'lists' : 'home')"
  >
    <template #back>
      <Button as-child variant="ghost" class="page-back">
        <Link :href="back.href"><ArrowLeft aria-hidden="true" />{{ back.label }}</Link>
      </Button>
    </template>
    <template #actions>
      <ActionMenu
        v-if="removal || (neutral && !neutral.active)"
        v-slot="{ triggerId }"
        :label="labels.actions!"
        framed
      >
        <DropdownMenuItem v-if="edit" @select="edition?.open(menuTrigger(triggerId))">
          <Pencil aria-hidden="true" />{{ labels.edit }}
        </DropdownMenuItem>
        <DropdownMenuItem
          v-if="wishActions && wishes.length > 1"
          @select="order?.open(menuTrigger(triggerId))"
        >
          <ArrowUpDown aria-hidden="true" />{{ wishLabels.order }}
        </DropdownMenuItem>
        <DropdownMenuItem v-if="neutral" @select="neutralPanel?.open(menuTrigger(triggerId))">
          <Eye aria-hidden="true" />{{ neutral.label }}
        </DropdownMenuItem>
        <DropdownMenuItem
          v-if="removal"
          destructive
          @select="deletion?.open(menuTrigger(triggerId))"
        >
          <Trash2 aria-hidden="true" />{{ labels.delete }}
        </DropdownMenuItem>
      </ActionMenu>
    </template>
    <template #hero>
      <div class="list-hero">
        <PersonAvatar v-bind="person" />
        <div class="list-hero-text">
          <p v-if="!own" class="list-eyebrow">{{ owner }}</p>
          <h1 class="page-title">
            <bdi>{{ name }}</bdi>
          </h1>
          <p class="list-date-row">
            <span>{{ date }}</span>
            <span v-if="countdown" class="countdown">{{ countdown }}</span>
          </p>
          <p v-if="sharing" class="list-eyebrow">{{ sharing }}</p>
        </div>
        <Button
          v-if="wishActions"
          class="list-hero-action"
          type="button"
          @click="panels?.add($event.currentTarget as HTMLElement)"
        >
          <Plus aria-hidden="true" />{{ wishLabels.add }}
        </Button>
        <div v-if="neutral" class="secrecy-line">
          <div class="secrecy-banner" :class="{ 'is-neutral': neutral.active }">
            <component :is="neutral.active ? Eye : EyeOff" aria-hidden="true" />
            <p>{{ secrets?.notice ?? neutral.label }}</p>
            <Button
              v-if="neutral.active || neutral.suggested"
              type="button"
              variant="secondary"
              :aria-label="neutral.actionLabel"
              @click="neutralPanel?.open($event.currentTarget as HTMLElement)"
            >
              {{ neutral.action }}
            </Button>
          </div>
        </div>
      </div>
    </template>
    <div class="page-sections">
      <Status v-model="status" class="toast" />
      <section class="list-group" aria-labelledby="wishes">
        <h2 id="wishes" :class="own ? 'sr-only' : 'group-title'">{{ labels.wishes }}</h2>
        <ul v-if="wishes.length" class="wish-stack">
          <WishCard
            v-for="wish in wishes"
            :key="wish.id"
            :wish="wish"
            :gift="secrets?.wishes[wish.id]"
            :wish-labels="wishLabels"
          >
            <WishMenu
              :edit="wish.edit"
              :wish-labels="wishLabels"
              :gift="secrets?.wishes[wish.id]"
              :gift-labels="secrets?.labels"
              @edit="panels?.edit(wish.edit!, $event)"
              @favorite="panels?.favorite(wish.edit!)"
              @remove="panels?.remove(wish.edit!, $event)"
              @gift="(action, trigger) => gifts?.run(action, secrets!.wishes[wish.id]!, trigger)"
            />
            <template v-if="secrets?.wishes[wish.id]" #action>
              <GiftAction
                :gift="secrets.wishes[wish.id]!"
                :busy="gifts?.pending === secrets.wishes[wish.id]"
                :busy-label="labels.busy!"
                @act="(action, trigger) => gifts?.run(action, secrets!.wishes[wish.id]!, trigger)"
              />
            </template>
          </WishCard>
        </ul>
        <Card v-else class="empty-card">
          {{ labels.no_wishes }}
          <template v-if="wishActions">{{ labels.no_wishes_help }}</template>
        </Card>
      </section>
      <SurpriseSection
        v-if="secrets?.surprises"
        :surprises="secrets.surprises"
        :gifts="gifts"
        :gift-labels="secrets.labels"
        :labels="labels"
        :wish-labels="wishLabels"
        :images-url="imagesUrl"
        :announce="announceGift"
      />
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
    <template v-if="wishActions">
      <WishPanels
        ref="panels"
        :labels="labels"
        :wish-labels="wishLabels"
        :warning="wishActions.warning"
        :store-url="wishActions.storeUrl"
        :images-url="imagesUrl"
        :announce="(message) => (status = message)"
      />
      <WishOrder
        ref="order"
        :labels="labels"
        :wish-labels="wishLabels"
        :wishes="wishes"
        :url="wishActions.orderUrl"
        :announce="(message) => (status = message)"
      />
    </template>
    <AdminAction
      v-if="edit"
      ref="edition"
      v-bind="edit"
      manual
      field="list"
      method="PUT"
      :title="labels.edit!"
      :initial="name"
      :labels="labels"
      :submit-label="labels.save"
      :announce="(message) => (status = message)"
    />
    <AdminAction
      v-if="removal"
      ref="deletion"
      manual
      method="DELETE"
      :title="removal.title"
      :url="removal.url"
      :labels="labels"
      :submit-label="labels.delete_short"
      :help="labels.delete_help"
      :announce="(message) => (status = message)"
    />
  </AppLayout>
</template>

<script setup lang="ts">
import { Link } from '@adonisjs/inertia/vue'
import { router } from '@inertiajs/vue3'
import { Eye, Gift } from 'lucide-vue-next'
import { computed } from 'vue'
import GiftAction from '~/components/gift_action.vue'
import GiftAlert from '~/components/gift_alert.vue'
import GiftMenu from '~/components/gift_menu.vue'
import type GiftPanels from '~/components/gift_panels.vue'
import KeptGiftStatus from '~/components/kept_gift_status.vue'
import DropdownMenuItem from '~/components/ui/dropdown-menu/dropdown_menu_item.vue'
import type { GiftGroup, KeptGiftTexts } from '~/types'

const props = defineProps<{
  kept: GiftGroup['gifts'][number]
  panels?: InstanceType<typeof GiftPanels>
  busyLabel: string
  labels: Record<string, string>
  giftLabels: KeptGiftTexts['labels']
}>()
const busy = computed(() => props.panels?.pending === props.kept.gift)
const acknowledging = computed(() => props.panels?.pendingUrl === props.kept.acknowledgeUrl)
</script>

<template>
  <li class="wish-card gift-card" :class="{ 'no-photo': !kept.image }">
    <GiftAlert
      v-for="alert in kept.alerts"
      :key="alert.kind"
      :alert="alert"
      :gift="kept.gift"
      :busy="busy"
      :acknowledging="acknowledging"
      :busy-label="busyLabel"
      :labels="labels"
      :gift-labels="giftLabels"
      @act="(action, trigger) => panels?.run(action, kept.gift, trigger)"
      @acknowledge="
        (body, trigger) => panels?.send(kept.gift, 'POST', kept.acknowledgeUrl, body, trigger)
      "
    />
    <div class="gift-row">
      <div v-if="kept.image" class="wish-media">
        <img :src="kept.image" alt="" loading="lazy" />
      </div>
      <div v-else class="wish-media is-blank" aria-hidden="true"><Gift /></div>
      <div class="wish-body">
        <div class="wish-card-head">
          <div class="wish-heading">
            <h3 class="wish-title">
              <Link :id="`gift-${kept.id}`" class="wish-link" :href="kept.href">
                <bdi>{{ kept.title }}</bdi>
              </Link>
            </h3>
            <p v-if="kept.price" class="wish-price">{{ kept.price }}</p>
            <p v-if="kept.moment" class="gift-meta">{{ kept.moment }}</p>
          </div>
          <GiftMenu
            :label="kept.gift.actionsLabel"
            :more="Boolean(kept.origin)"
            :gift="kept.gift"
            :gift-labels="giftLabels"
            :without-release="kept.alerts.some(({ kind }) => kind === 'withdrawn')"
            @gift="(action, trigger) => panels?.run(action, kept.gift, trigger)"
          >
            <DropdownMenuItem v-if="kept.origin" @select="router.visit(kept.origin.href)">
              <Eye aria-hidden="true" />{{ kept.origin.text }}
            </DropdownMenuItem>
          </GiftMenu>
        </div>
        <div class="wish-foot">
          <KeptGiftStatus :kept="kept" />
          <GiftAction
            :gift="kept.gift"
            :busy="busy && !acknowledging"
            :busy-label="busyLabel"
            primary
            @act="(action, trigger) => panels?.run(action, kept.gift, trigger)"
          />
        </div>
      </div>
    </div>
  </li>
</template>

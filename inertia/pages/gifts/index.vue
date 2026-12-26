<script setup lang="ts">
import { Link } from '@adonisjs/inertia/vue'
import { Head } from '@inertiajs/vue3'
import { Gift } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import GiftCard from '~/components/gift_card.vue'
import GiftPanels from '~/components/gift_panels.vue'
import NeutralPanel from '~/components/neutral_panel.vue'
import PersonAvatar from '~/components/person_avatar.vue'
import SecrecyBanner from '~/components/secrecy_banner.vue'
import { Button } from '~/components/ui/button'
import Card from '~/components/ui/card.vue'
import Status from '~/components/ui/status.vue'
import { appShell } from '~/composables/app_shell'
import { useFlashStatus } from '~/composables/flash_status'
import { useGiftStatus } from '~/composables/gift_status'
import AppLayout from '~/layouts/app_layout.vue'
import type { GiftGroup, KeptGiftTexts, NeutralView, PageShell, PersonAppearance } from '~/types'

type Tab = { text: string; href: string; current: boolean }

/** In the neutral view the page only holds the way out of it. */
const props = defineProps<
  PageShell & {
    title: string
    neutral: Pick<NeutralView, 'active'> & Partial<NeutralView>
    labels: Record<string, string>
    people?: Array<PersonAppearance & { id: string; href: string; current: boolean }>
    tabs?: Tab[]
    groups?: GiftGroup[]
    empty?: { text: string; link: { href: string; text: string } | null } | null
    giftLabels?: Record<string, string>
    secrets?: KeptGiftTexts
  }
>()
const status = useFlashStatus()
const announce = useGiftStatus(status, props)
const panels = ref<InstanceType<typeof GiftPanels>>()
const neutralPanel = ref<InstanceType<typeof NeutralPanel>>()
const neutralView = computed(() => (props.neutral.active ? (props.neutral as NeutralView) : null))
/** Outlives the neutral view: the panel that leaves it has the focus to give back. */
const leaving = computed<NeutralView | null>((last) => neutralView.value ?? last ?? null)
</script>

<template>
  <Head :title="`${title} - ${brand}`" />
  <AppLayout class="wide-page" :title="title" v-bind="appShell(props, 'gifts')">
    <Status v-model="status" class="toast" />
    <SecrecyBanner
      v-if="neutralView"
      :neutral="neutralView"
      @open="(trigger) => neutralPanel?.open(trigger)"
    />
    <div v-if="groups && giftLabels && secrets" class="gifts-page">
      <div class="gift-filters">
        <div
          v-if="people && people.length > 1"
          class="giver-bar"
          role="group"
          :aria-label="giftLabels.people"
        >
          <Link
            v-for="person in people"
            :key="person.id"
            class="giver-pill"
            :href="person.href"
            :aria-current="person.current || undefined"
            preserve-state
            @click="status = ''"
          >
            <PersonAvatar :name="person.name" :color="person.color" :shape="person.shape" />
            <bdi>{{ person.name }}</bdi>
          </Link>
        </div>
        <nav class="gift-tabs" :aria-label="giftLabels.tabs">
          <Link
            v-for="(tab, index) in tabs"
            :key="index"
            :href="tab.href"
            :aria-current="tab.current ? 'page' : undefined"
            preserve-state
            @click="status = ''"
          >
            {{ tab.text }}
          </Link>
        </nav>
      </div>
      <section
        v-for="group in groups"
        :key="group.gifts[0]!.id"
        class="person-tile"
        :class="`avatar-${group.person.color}`"
      >
        <div class="person-head">
          <PersonAvatar v-bind="group.person" />
          <div class="person-head-text">
            <h2 class="person-name">
              <bdi>{{ group.person.name }}</bdi>
            </h2>
            <p v-if="group.list" class="gift-meta">
              <span>
                <bdi>{{ group.list }}</bdi> · {{ group.date }}
              </span>
              <span v-if="group.countdown" class="countdown">{{ group.countdown }}</span>
            </p>
          </div>
          <p v-if="group.total" class="gift-total">{{ group.total }}</p>
        </div>
        <ul class="wish-stack">
          <GiftCard
            v-for="kept in group.gifts"
            :key="kept.id"
            :kept="kept"
            :panels="panels"
            :busy-label="labels.busy!"
            :labels="giftLabels"
            :gift-labels="secrets.labels"
          />
        </ul>
      </section>
      <Card v-if="empty" class="gift-empty">
        <Gift aria-hidden="true" />
        <p>{{ empty.text }}</p>
        <Button v-if="empty.link" as-child variant="secondary">
          <Link :href="empty.link.href">{{ empty.link.text }}</Link>
        </Button>
      </Card>
    </div>
    <GiftPanels
      v-if="secrets"
      ref="panels"
      :secrets="secrets"
      :labels="labels"
      :announce="announce"
    />
    <NeutralPanel
      v-if="leaving"
      ref="neutralPanel"
      :neutral="leaving"
      :labels="labels"
      :announce="(message) => (status = message)"
    />
  </AppLayout>
</template>

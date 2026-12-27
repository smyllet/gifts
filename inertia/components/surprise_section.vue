<script setup lang="ts">
import { EyeOff, Sparkles } from 'lucide-vue-next'
import { nextTick, ref, watch } from 'vue'
import GiftAction from '~/components/gift_action.vue'
import type GiftPanels from '~/components/gift_panels.vue'
import ProposerNote from '~/components/proposer_note.vue'
import SurpriseMenu from '~/components/surprise_menu.vue'
import SurprisePanels from '~/components/surprise_panels.vue'
import { Button } from '~/components/ui/button'
import WishCard from '~/components/wish_card.vue'
import type { SurpriseSection } from '~/types'

/** The Surprises of a List, for everyone but the Recipient: the server sends them nothing. */
const props = defineProps<{
  surprises: SurpriseSection
  /** The actions of the giver, shared with the Wishes of the page. */
  gifts: InstanceType<typeof GiftPanels> | undefined
  giftLabels: Record<string, string>
  labels: Record<string, string>
  wishLabels: Record<string, string>
  imagesUrl: string
  previewUrl: string
  announce: (message: string) => void
}>()
const panels = ref<InstanceType<typeof SurprisePanels>>()
let proposed = false

/** The card just added takes the keyboard: it is below the button that opened the form. */
watch(
  () => props.surprises.items,
  async (items, before) => {
    const added = items.find(({ id }) => !before.some((item) => item.id === id))
    if (!proposed || !added) return
    proposed = false
    await nextTick()
    document.getElementById(`wish-${added.id}`)?.focus()
  }
)
</script>

<template>
  <section class="surprises-section" aria-labelledby="surprises">
    <div class="surprises-head">
      <div>
        <h2 id="surprises" class="group-title">{{ surprises.title }}</h2>
        <p class="surprises-sub">
          <EyeOff aria-hidden="true" /><span>{{ surprises.help }}</span>
        </p>
      </div>
      <Button
        v-if="surprises.propose"
        type="button"
        variant="secondary"
        @click="panels?.propose($event.currentTarget as HTMLElement)"
      >
        <Sparkles aria-hidden="true" />{{ surprises.labels.propose }}
      </Button>
    </div>
    <ul v-if="surprises.items.length" class="wish-stack">
      <WishCard
        v-for="surprise in surprises.items"
        :key="surprise.id"
        :wish="surprise"
        :gift="surprise.gift"
        :wish-labels="wishLabels"
      >
        <SurpriseMenu
          :gift="surprise.gift"
          :edit="surprise.edit"
          :removal="surprise.removal"
          :labels="surprises.labels"
          :gift-labels="giftLabels"
          @edit="panels?.edit(surprise.edit!, $event)"
          @remove="panels?.remove(surprise.removal!, $event)"
          @gift="(action, trigger) => gifts?.run(action, surprise.gift, trigger)"
        />
        <template #proposer><ProposerNote :proposer="surprise.proposer" /></template>
        <template #action>
          <GiftAction
            :gift="surprise.gift"
            :busy="gifts?.pending === surprise.gift"
            :busy-label="labels.busy!"
            @act="(action, trigger) => gifts?.run(action, surprise.gift, trigger)"
          />
        </template>
      </WishCard>
    </ul>
    <SurprisePanels
      ref="panels"
      :labels="labels"
      :wish-labels="wishLabels"
      :surprise-labels="surprises.labels"
      :form-help="surprises.formHelp"
      :images-url="imagesUrl"
      :preview-url="previewUrl"
      :propose="surprises.propose"
      :announce="announce"
      @proposed="proposed = true"
    />
  </section>
</template>

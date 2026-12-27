<script setup lang="ts">
import { Link } from '@adonisjs/inertia/vue'
import { Gift, Heart } from 'lucide-vue-next'
import GiftStatus from '~/components/gift_status.vue'
import ReceivedStatus from '~/components/received_status.vue'
import type { GiftState, WishCard } from '~/types'

/** The card of a Wish or of a Surprise, which has no favourite and says who proposes it. */
defineProps<{
  wish: Omit<WishCard, 'edit'>
  gift?: GiftState
  wishLabels: Record<string, string>
}>()
</script>

<template>
  <li
    class="wish-card"
    :class="{
      'no-photo': !wish.image,
      'is-mine': gift?.reservation?.mine,
      'is-taken': gift?.reservation && !gift.reservation.mine,
    }"
  >
    <div v-if="wish.image" class="wish-media"><img :src="wish.image" alt="" loading="lazy" /></div>
    <div v-else class="wish-media is-blank" aria-hidden="true"><Gift /></div>
    <div class="wish-body">
      <span v-if="wish.favorite" class="fav-pill">
        <Heart aria-hidden="true" />{{ wishLabels.favorite }}
      </span>
      <div class="wish-card-head">
        <div class="wish-heading">
          <h3 class="wish-title">
            <Link :id="`wish-${wish.id}`" class="wish-link" :href="wish.href">
              <bdi>{{ wish.title }}</bdi>
            </Link>
          </h3>
          <p v-if="wish.price" class="wish-price">{{ wish.price }}</p>
        </div>
        <slot />
      </div>
      <slot name="proposer" />
      <div v-if="wish.received" class="wish-foot">
        <ReceivedStatus :label="wishLabels.received!" />
      </div>
      <div v-else-if="gift" class="wish-foot">
        <GiftStatus v-if="gift.reservation" :reservation="gift.reservation" />
        <slot name="action" />
      </div>
    </div>
  </li>
</template>

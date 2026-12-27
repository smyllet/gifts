<script setup lang="ts">
import { Link } from '@adonisjs/inertia/vue'
import { Head, router } from '@inertiajs/vue3'
import {
  ArrowLeft,
  BookmarkX,
  Check,
  ChevronRight,
  PackageCheck,
  Pencil,
  TriangleAlert,
  UsersRound,
} from 'lucide-vue-next'
import { computed, nextTick, reactive, ref } from 'vue'
import NeutralPanel from '~/components/neutral_panel.vue'
import PushCard from '~/components/push_card.vue'
import SecrecyBanner from '~/components/secrecy_banner.vue'
import { Button } from '~/components/ui/button'
import Card from '~/components/ui/card.vue'
import Status from '~/components/ui/status.vue'
import { appShell } from '~/composables/app_shell'
import { useFlashStatus } from '~/composables/flash_status'
import { useGiftStatus } from '~/composables/gift_status'
import { failureText, jsonRequest } from '~/composables/json_request'
import AppLayout from '~/layouts/app_layout.vue'
import type { NeutralView, PageShell, PushOffer } from '~/types'

const icons = {
  wish_changed: Pencil,
  wish_withdrawn: TriangleAlert,
  wish_received: PackageCheck,
  reservation_released: BookmarkX,
  manager_added: UsersRound,
}

/** In the neutral view the page only holds the way out of it. */
const props = defineProps<
  PageShell & {
    title: string
    neutral: Pick<NeutralView, 'active'> & Partial<NeutralView>
    labels: Record<string, string>
    items?: Array<{
      id: string
      kind: keyof typeof icons
      text: string
      about: string | null
      when: string
      isNew: boolean
      openUrl: string
    }>
    empty?: string
    readAll?: { url: string; label: string } | null
    newerUrl?: string | null
    olderUrl?: string | null
    push?: PushOffer | null
  }
>()
const neutralView = computed(() => (props.neutral.active ? (props.neutral as NeutralView) : null))
/** Outlives the neutral view: the panel that leaves it has the focus to give back. */
const leaving = computed<NeutralView | null>((last) => neutralView.value ?? last ?? null)
const neutralPanel = ref<InstanceType<typeof NeutralPanel>>()
const status = useFlashStatus()
const announce = useGiftStatus(
  status,
  reactive({ secrets: computed(() => props.items), neutral: computed(() => props.neutral) })
)
const busy = ref(false)

/** Sends an action of the page, then does `next` with its answer. */
async function act(url: string, next: (result: { href: string; message: string }) => void) {
  if (busy.value) return
  busy.value = true
  announce('')
  try {
    const response = await jsonRequest('POST', url)
    if (response.redirected) return window.location.assign(response.url)
    const result = await response.json()
    if (response.ok) return next(result)
    announce(result.message ?? props.labels.failure)
    // The page is out of date: gone in the meantime, or the neutral view is open.
    router.reload()
  } catch (reason) {
    announce(failureText(reason, props.labels.failure!))
  } finally {
    busy.value = false
  }
}

const open = (url: string) => act(url, ({ href }) => router.visit(href))

const markAllRead = (url: string) =>
  act(url, ({ message }) => {
    announce(message)
    router.reload({
      // The button goes with what was new.
      onSuccess: async () => {
        await nextTick()
        if (document.activeElement === document.body)
          document.getElementById('main-content')?.focus()
      },
    })
  })
</script>

<template>
  <Head :title="`${title} - ${brand}`" />
  <AppLayout :title="title" v-bind="appShell(props, 'notifications')">
    <template #back>
      <Button as-child variant="ghost" class="page-back mobile-back" size="icon">
        <Link :href="homeUrl" :aria-label="homeLabel"><ArrowLeft aria-hidden="true" /></Link>
      </Button>
    </template>
    <Status v-model="status" class="toast" />
    <SecrecyBanner
      v-if="neutralView"
      :neutral="neutralView"
      @open="(trigger) => neutralPanel?.open(trigger)"
    />
    <div v-if="items" class="page-sections">
      <div class="news">
        <Button
          v-if="readAll"
          type="button"
          variant="ghost"
          class="read-all"
          :aria-disabled="busy"
          @click="markAllRead(readAll.url)"
        >
          <Check aria-hidden="true" />{{ readAll.label }}
        </Button>
        <Card v-if="items.length" as="ul" class="admin-list news-list">
          <li v-for="item in items" :key="item.id">
            <button
              type="button"
              class="admin-row-link news-row"
              :class="{ 'is-new': item.isNew }"
              :aria-disabled="busy"
              @click="open(item.openUrl)"
            >
              <component :is="icons[item.kind]" class="row-icon" aria-hidden="true" />
              <span class="row-label">
                <bdi>{{ item.text }}</bdi>
                <span class="row-description">
                  <bdi v-if="item.about">{{ item.about }} · </bdi>{{ item.when }}
                  <span v-if="item.isNew" class="news-inline">
                    · <strong>{{ labels.new }}</strong>
                  </span>
                </span>
              </span>
              <span v-if="item.isNew" class="news-new">{{ labels.new }}</span>
              <ChevronRight class="row-arrow" aria-hidden="true" />
            </button>
          </li>
        </Card>
        <Card v-else class="empty-card">{{ empty }}</Card>
        <nav v-if="newerUrl || olderUrl" class="news-pages" :aria-label="labels.pages">
          <Button v-if="newerUrl" as-child variant="secondary">
            <Link :href="newerUrl">{{ labels.newer }}</Link>
          </Button>
          <Button v-if="olderUrl" as-child variant="secondary">
            <Link :href="olderUrl">{{ labels.older }}</Link>
          </Button>
        </nav>
      </div>
      <PushCard v-if="push" :push="push" :announce="announce" />
    </div>
    <NeutralPanel
      v-if="leaving"
      ref="neutralPanel"
      :neutral="leaving"
      :labels="labels"
      :announce="(message) => (status = message)"
    />
  </AppLayout>
</template>

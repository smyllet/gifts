<script setup lang="ts">
import { Head, router } from '@inertiajs/vue3'
import { EyeOff, Gift, Heart, X } from 'lucide-vue-next'
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import PersonAvatar from '~/components/person_avatar.vue'
import { Button } from '~/components/ui/button'
import Card from '~/components/ui/card.vue'
import DialogContent from '~/components/ui/dialog/dialog_content.vue'
import DialogTitle from '~/components/ui/dialog/dialog_title.vue'
import ReceivedStatus from '~/components/received_status.vue'
import WishVisit from '~/components/wish_visit.vue'
import { failureText, jsonRequest, NetworkError } from '~/composables/json_request'
import { endSharedView } from '~/shared_view'
import type { PersonAppearance, SharedWish } from '~/types'

/** What someone without Account sees of a List. Who sees it in the application never gets here. */
const props = defineProps<{
  brand: string
  brandInitial: string
  person: PersonAppearance
  name: string
  pageTitle: string
  owner: string
  date: string
  countdown: string | null
  wishes: SharedWish[]
  question: { text: string; yes: string; no: string; close: string } | null
  answerUrl: string
  secrets: { taken: string[] } | null
  notice: { taken: string; help: string; hide: string | null } | null
  revealed: string | null
  accountMarker: string | null
  neutral: { active: boolean } | null
  labels: Record<string, string>
  wishLabels: Record<string, string>
}>()

type Answer = 'yes' | 'no' | 'hide'
const busy = ref(false)
const error = ref('')
/** « Cacher » takes effect on screen before the server answers, and even if it never does. */
const hidden = ref(false)
/** Closing the question answers nothing: it comes back with the next page. */
const dismissed = ref(false)
const taken = computed(() => new Set(hidden.value ? [] : props.secrets?.taken))
const yes = ref<InstanceType<typeof Button>>()
const hide = ref<InstanceType<typeof Button>>()
const main = ref<HTMLElement>()
const dialog = ref<InstanceType<typeof DialogContent>>()
const opened = ref<SharedWish>()
let opener: HTMLElement | null = null

/** The link can be dead by now: only a whole page says so. Any other failure is told on this one. */
function reload() {
  let done = false
  return new Promise<boolean>((resolve, reject) => {
    router.reload({
      onHttpException: ({ status }) => {
        if (status === 404) window.location.reload()
        return false
      },
      onNetworkError: () => {
        reject(new NetworkError())
        return false
      },
      onSuccess: () => (done = true),
      onFinish: () => resolve(done),
    })
  })
}

async function send(value: Answer) {
  const first = await jsonRequest('POST', props.answerUrl, { answer: value })
  if (first.status !== 403) return first
  // A page opened long ago: it takes a new session to answer.
  await reload()
  return jsonRequest('POST', props.answerUrl, { answer: value })
}

async function answer(value: Answer) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  hidden.value = value === 'hide'
  if (hidden.value) endSharedView(props.answerUrl.replace(/\/answer$/, ''), props.revealed)
  await nextTick()
  // Nothing revealed is left on screen: the guard would only load the page once more.
  if (hidden.value) window.accountGuard.show(props.accountMarker, props.neutral?.active, null)
  let done = false
  let failure = props.labels.failure!
  try {
    const response = await send(value)
    if (response.status === 404) return window.location.reload()
    done = response.ok && (await reload())
  } catch (cause) {
    failure = failureText(cause, failure)
  }
  busy.value = false
  if (!done) error.value = failure
  await nextTick()
  const next = done ? (hide.value ?? yes.value)?.$el : null
  if (next) next.focus()
  else if (document.activeElement === document.body) main.value?.focus()
}

function dismiss() {
  if (busy.value) return
  dismissed.value = true
  error.value = ''
  main.value?.focus()
}

async function open(wish: SharedWish, trigger: EventTarget | null) {
  opened.value = wish
  opener = trigger as HTMLElement
  await nextTick()
  dialog.value?.show()
}

function onClose() {
  const focused = document.activeElement
  if (focused && focused !== document.body && !dialog.value?.element?.contains(focused)) return
  opener?.focus()
}

function onPageHide() {
  dialog.value?.close()
}
onMounted(() => window.addEventListener('pagehide', onPageHide))
onUnmounted(() => window.removeEventListener('pagehide', onPageHide))
</script>

<template>
  <Head>
    <title>{{ pageTitle }}</title>
    <meta head-key="preview" property="og:title" :content="pageTitle" />
  </Head>
  <main
    id="main-content"
    ref="main"
    class="shared-page"
    :class="`avatar-${person.color}`"
    tabindex="-1"
  >
    <div class="brand">
      <span class="brand-mark" aria-hidden="true">{{ brandInitial }}</span>
      {{ brand }}
    </div>
    <div class="list-hero is-card">
      <PersonAvatar v-bind="person" />
      <div class="list-hero-text">
        <p class="list-eyebrow">{{ owner }}</p>
        <h1 class="page-title">
          <bdi>{{ name }}</bdi>
        </h1>
        <p class="list-date-row">
          <span>{{ date }}</span>
          <span v-if="countdown" class="countdown">{{ countdown }}</span>
        </p>
      </div>
    </div>
    <Card
      v-if="question && !dismissed"
      class="guest-ask is-question"
      role="group"
      aria-labelledby="question"
    >
      <p id="question">
        <strong>{{ question.text }}</strong>
      </p>
      <div class="btn-pair">
        <Button
          ref="yes"
          type="button"
          variant="secondary"
          :aria-disabled="busy"
          @click="answer('yes')"
        >
          {{ question.yes }}
        </Button>
        <Button type="button" variant="secondary" :aria-disabled="busy" @click="answer('no')">
          {{ question.no }}
        </Button>
      </div>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        :aria-label="question.close"
        :aria-disabled="busy"
        @click="dismiss"
      >
        <X aria-hidden="true" />
      </Button>
    </Card>
    <Card v-else-if="notice" class="guest-ask">
      <p v-if="!hidden">{{ notice.help }}</p>
      <Button
        v-if="notice.hide"
        ref="hide"
        type="button"
        variant="secondary"
        :aria-disabled="busy"
        @click="answer('hide')"
      >
        <EyeOff aria-hidden="true" />{{ notice.hide }}
      </Button>
    </Card>
    <p class="device-status field-error" role="alert">{{ error }}</p>
    <section aria-labelledby="wishes">
      <h2 id="wishes" class="sr-only">{{ labels.wishes }}</h2>
      <ul v-if="wishes.length" class="wish-stack">
        <li
          v-for="wish in wishes"
          :key="wish.id"
          class="wish-card"
          :class="{ 'no-photo': !wish.image, 'is-taken': taken.has(wish.id) && !wish.received }"
        >
          <div v-if="wish.image" class="wish-media">
            <img :src="wish.image" alt="" loading="lazy" />
          </div>
          <div v-else class="wish-media is-blank" aria-hidden="true"><Gift /></div>
          <div class="wish-body">
            <span v-if="wish.favorite" class="fav-pill">
              <Heart aria-hidden="true" />{{ wishLabels.favorite }}
            </span>
            <div class="wish-heading">
              <h3 class="wish-title">
                <button class="wish-link" type="button" @click="open(wish, $event.currentTarget)">
                  <bdi>{{ wish.title }}</bdi>
                </button>
              </h3>
              <p v-if="wish.price" class="wish-price">{{ wish.price }}</p>
            </div>
            <ReceivedStatus v-if="wish.received" :label="wishLabels.received!" />
            <p v-else-if="taken.has(wish.id)" class="status-note">
              <span class="status-text">{{ notice?.taken }}</span>
            </p>
          </div>
        </li>
      </ul>
      <Card v-else class="empty-card">{{ labels.empty }}</Card>
    </section>
    <DialogContent
      v-if="opened"
      ref="dialog"
      :aria-describedby="undefined"
      :close-label="labels.close!"
      :class="`avatar-${person.color}`"
      @close="onClose"
    >
      <div class="device-fields">
        <DialogTitle tabindex="-1">
          <bdi>{{ opened.title }}</bdi>
        </DialogTitle>
        <div v-if="opened.largeImage" class="wish-media">
          <img :src="opened.largeImage" alt="" />
        </div>
        <p v-if="opened.price" class="detail-price">{{ opened.price }}</p>
        <p v-if="opened.note" class="shared-note">{{ opened.note }}</p>
        <ul v-if="opened.variants.length" class="variant-list" :aria-label="wishLabels.choice">
          <li v-for="(variant, index) in opened.variants" :key="index" class="variant-card">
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
            <span v-if="variant.preferred" class="pref-pill">{{ wishLabels.preferred }}</span>
            <WishVisit v-if="variant.link" :link="variant.link" :wish-labels="wishLabels" />
          </li>
        </ul>
        <WishVisit v-if="opened.link" :link="opened.link" :wish-labels="wishLabels" />
      </div>
    </DialogContent>
  </main>
</template>

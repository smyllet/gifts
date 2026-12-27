<script setup lang="ts">
import { router } from '@inertiajs/vue3'
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import AdminAction from '~/components/admin_action.vue'
import PersonAvatar from '~/components/person_avatar.vue'
import Panel from '~/components/panel.vue'
import { failureText, jsonRequest } from '~/composables/json_request'
import type { FieldError, GiftAction, GiftState, GiftTexts, KeptGiftTexts } from '~/types'

/** The actions of the giver on the Wishes and the Surprises of a page. */
const props = defineProps<{
  secrets: KeptGiftTexts & Partial<GiftTexts>
  labels: Record<string, string>
  announce: (message: string) => void
  /** Where to go once the gift of this page is given up. */
  leadsTo?: string
}>()
const choice = ref<InstanceType<typeof Panel>>()
const release = ref<InstanceType<typeof AdminAction>>()
const gift = ref<GiftState>()
const variantId = ref<string | null>(null)
const giverId = ref<string | null>(null)
const refusal = ref<FieldError>()
/** Takes the focus back when the button that opened a panel is gone: the title of its gift. */
const giftTitle = ref<string>()
const giving = computed(() => Boolean(gift.value?.give))
const giver = computed(() => props.secrets.givers.find(({ id }) => id === giverId.value))
const complete = computed(
  () => (variantId.value || !gift.value?.variants.length) && (giver.value || !giving.value)
)
const focused = computed(() => {
  const variants = gift.value?.variants ?? []
  return Math.max(
    0,
    variants.findIndex(({ id }) => id === gift.value?.change?.variantId)
  )
})
/** The Wish whose direct action awaits its answer, then the reloaded page. */
const pending = shallowRef<GiftState | null>(null)
const pendingUrl = ref<string>()

async function run(action: GiftAction, chosen: GiftState, trigger: HTMLElement | null) {
  const { give, change, variants } = chosen
  const { givers } = props.secrets
  const only = givers.length === 1 ? givers[0]!.id : null
  if (action === 'give' && !variants.length && only)
    return send(chosen, 'POST', give!.url, { giverId: only }, trigger)
  if (action === 'buy') return send(chosen, 'PUT', change!.url, { status: 'bought' }, trigger)
  if (action === 'unbuy') return send(chosen, 'PUT', change!.url, { status: 'reserved' }, trigger)
  gift.value = chosen
  variantId.value = change?.variantId ?? null
  giverId.value = only
  giftTitle.value = titleOf(trigger)
  refusal.value = undefined
  await nextTick()
  return (action === 'release' ? release : choice).value?.open(trigger)
}

async function send(
  chosen: GiftState,
  method: string,
  url: string,
  body: unknown,
  trigger: HTMLElement | null
) {
  if (pending.value) return
  pending.value = chosen
  pendingUrl.value = url
  props.announce('')
  try {
    const response = await jsonRequest(method, url, body)
    if (response.redirected) return window.location.assign(response.url)
    const result = await response.json()
    props.announce(result.message ?? props.labels.failure)
    // Refused: someone was faster, and the page is out of date.
    const title = titleOf(trigger)
    router.reload({ onSuccess: () => keepFocus(title), onFinish: () => (pending.value = null) })
  } catch (reason) {
    props.announce(failureText(reason, props.labels.failure!))
    pending.value = null
  }
}

/** The title of the card of a gift, or the one of the page of a gift in « Mes cadeaux ». */
function titleOf(trigger: HTMLElement | null) {
  const card = trigger?.closest('.wish-card')
  return (card?.querySelector('.wish-link') ?? document.getElementById('gift-title'))?.id
}

/** The button used may be gone. */
async function keepFocus(title?: string) {
  await nextTick()
  if (document.activeElement !== document.body) return
  const next = document.getElementById(title ?? '')
  ;(next ?? document.getElementById('main-content'))?.focus()
}

/** The reloaded card may have grown and pushed the keyboard's place out of the window. */
watch(
  () => props.secrets,
  async () => {
    await nextTick()
    document.querySelector('.wish-card :focus-visible')?.scrollIntoView({ block: 'nearest' })
  }
)

function request() {
  const { give, change } = gift.value!
  return give
    ? {
        method: 'POST' as const,
        url: give.url,
        body: { giverId: giverId.value, variantId: variantId.value },
      }
    : { method: 'PUT' as const, url: change!.url, body: { variantId: variantId.value } }
}

function refused(errors: FieldError[]) {
  refusal.value = errors[0]
}

defineExpose({ run, send, pending, pendingUrl })
</script>

<template>
  <Panel
    v-if="gift"
    ref="choice"
    :title="giving ? secrets.giveTitle! : secrets.labels.change_variant!"
    :labels="labels"
    :submit-label="giving ? (giver?.text ?? secrets.labels.give!) : secrets.labels.save!"
    :waiting="!complete"
    :focus-target="giftTitle"
    :announce="announce"
    :request="request"
    @reloaded="keepFocus(giftTitle)"
    @refused="refused"
    @conflict="router.reload()"
  >
    <template #default="{ busy: sending }">
      <p v-if="giving" class="panel-sub">
        <bdi>{{ gift.title }}</bdi>
      </p>
      <fieldset
        v-if="gift.variants.length"
        :disabled="sending"
        :aria-describedby="refusal?.field === 'variantId' ? 'variant-error' : undefined"
      >
        <legend>{{ secrets.labels.which }}</legend>
        <p id="variant-error" class="field-error" role="alert">
          {{ refusal?.field === 'variantId' ? refusal.message : '' }}
        </p>
        <label v-for="(variant, index) in gift.variants" :key="variant.id" class="admin-choice">
          <input
            v-model="variantId"
            type="radio"
            name="variant"
            :value="variant.id"
            :data-first-field="index === focused || undefined"
          />
          <span class="choice-name">
            <span>
              <bdi>{{ variant.name }}</bdi>
              <span v-if="variant.price" class="choice-sub">{{ variant.price }}</span>
            </span>
            <span v-if="variant.preferred" class="pref-pill">{{ secrets.labels.preferred }}</span>
          </span>
        </label>
      </fieldset>
      <fieldset
        v-if="giving && secrets.givers.length > 1"
        :disabled="sending"
        :aria-describedby="refusal?.field === 'giverId' ? 'giver-error' : undefined"
      >
        <legend>{{ secrets.labels.who }}</legend>
        <p id="giver-error" class="field-error" role="alert">
          {{ refusal?.field === 'giverId' ? refusal.message : '' }}
        </p>
        <label v-for="(person, index) in secrets.givers" :key="person.id" class="admin-choice">
          <input
            v-model="giverId"
            type="radio"
            name="giver"
            :value="person.id"
            :data-first-field="(!gift.variants.length && !index) || undefined"
          />
          <PersonAvatar :name="person.name" :color="person.color" :shape="person.shape" />
          <span class="choice-name">
            <bdi>{{ person.name }}</bdi>
          </span>
        </label>
      </fieldset>
      <p v-if="giving" class="list-form-help" aria-live="polite">
        {{ giver?.help ?? secrets.giveHelp }}
      </p>
    </template>
  </Panel>
  <AdminAction
    v-if="gift?.change"
    ref="release"
    manual
    method="DELETE"
    :title="gift.change.release.title"
    :url="gift.change.url"
    :labels="labels"
    :submit-label="secrets.labels.release_submit"
    :help="gift.change.release.help"
    :focus-target="giftTitle"
    :announce="announce"
    :leads-to="leadsTo"
    secret
  />
</template>

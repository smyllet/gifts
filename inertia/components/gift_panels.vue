<script setup lang="ts">
import { router } from '@inertiajs/vue3'
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import AdminAction from '~/components/admin_action.vue'
import Panel from '~/components/panel.vue'
import { jsonRequest } from '~/composables/json_request'
import type { FieldError, GiftAction, GiftSecrets, GiftState } from '~/types'

/** The actions of the giver on the Wishes of a page. */
const props = defineProps<{
  secrets: GiftSecrets
  labels: Record<string, string>
  announce: (message: string) => void
}>()
const choice = ref<InstanceType<typeof Panel>>()
const release = ref<InstanceType<typeof AdminAction>>()
const gift = ref<GiftState>()
const variantId = ref<string | null>(null)
const refusal = ref('')
const giving = computed(() => Boolean(gift.value?.give))
const focused = computed(() => {
  const variants = gift.value?.variants ?? []
  return Math.max(
    0,
    variants.findIndex(({ id }) => id === gift.value?.change?.variantId)
  )
})
/** The Wish whose direct action awaits its answer, then the reloaded page. */
const pending = shallowRef<GiftState | null>(null)

async function run(action: GiftAction, chosen: GiftState, trigger: HTMLElement | null) {
  const { give, change, variants } = chosen
  if (action === 'give' && !variants.length) return send(chosen, 'POST', give!.url, {}, trigger)
  if (action === 'buy') return send(chosen, 'PUT', change!.url, { status: 'bought' }, trigger)
  if (action === 'unbuy') return send(chosen, 'PUT', change!.url, { status: 'reserved' }, trigger)
  gift.value = chosen
  variantId.value = change?.variantId ?? null
  refusal.value = ''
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
  props.announce('')
  try {
    const response = await jsonRequest(method, url, body)
    if (response.redirected) return window.location.assign(response.url)
    const result = await response.json()
    props.announce(result.message ?? props.labels.failure)
    // Refused: someone was faster, and the page is out of date.
    const card = trigger?.closest('.wish-card')
    router.reload({ onSuccess: () => keepFocus(card), onFinish: () => (pending.value = null) })
  } catch {
    props.announce(props.labels.failure!)
    pending.value = null
  }
}

/** The button used may be gone. */
async function keepFocus(card?: Element | null) {
  await nextTick()
  if (document.activeElement !== document.body) return
  const next = card?.isConnected && card.querySelector<HTMLElement>('.wish-link')
  ;(next || document.getElementById('main-content'))?.focus()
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
  const body = { variantId: variantId.value }
  return give
    ? { method: 'POST' as const, url: give.url, body }
    : { method: 'PUT' as const, url: change!.url, body }
}

function refused(errors: FieldError[]) {
  refusal.value = errors[0]?.message ?? ''
}

defineExpose({ run, pending })
</script>

<template>
  <Panel
    v-if="gift"
    ref="choice"
    :title="giving ? secrets.giveTitle : secrets.labels.change_variant!"
    :labels="labels"
    :submit-label="giving ? secrets.labels.give! : secrets.labels.save!"
    :waiting="!variantId"
    :announce="announce"
    :request="request"
    @refused="refused"
    @conflict="router.reload()"
  >
    <template #default="{ busy: sending }">
      <p v-if="giving" class="panel-sub">
        <bdi>{{ gift.title }}</bdi>
      </p>
      <fieldset :disabled="sending" :aria-describedby="refusal ? 'variant-error' : undefined">
        <legend>{{ secrets.labels.which }}</legend>
        <p id="variant-error" class="field-error" role="alert">{{ refusal }}</p>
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
      <p v-if="giving" class="list-form-help">{{ secrets.giveHelp }}</p>
    </template>
  </Panel>
  <AdminAction
    v-if="gift?.change"
    ref="release"
    manual
    method="DELETE"
    :title="secrets.labels.release_title!"
    :url="gift.change.url"
    :labels="labels"
    :submit-label="secrets.labels.release_submit"
    :help="gift.change.releaseHelp"
    :announce="announce"
  />
</template>

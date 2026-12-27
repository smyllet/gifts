<script setup lang="ts">
import { router } from '@inertiajs/vue3'
import { nextTick, ref } from 'vue'
import AdminAction from '~/components/admin_action.vue'
import WishForm from '~/components/wish_form.vue'
import { failureText, jsonRequest } from '~/composables/json_request'
import type { WishEdit } from '~/types'

/** The actions on the Wishes of a page: one form and one confirmation for all of them. */
const props = defineProps<{
  labels: Record<string, string>
  wishLabels: Record<string, string>
  warning: string | null
  imagesUrl: string
  previewUrl: string
  storeUrl?: string
  announce: (message: string) => void
}>()
const form = ref<InstanceType<typeof WishForm>>()
const removal = ref<InstanceType<typeof AdminAction>>()
const removed = ref<WishEdit>()

async function remove(edit: WishEdit, trigger: HTMLElement | null) {
  removed.value = edit
  await nextTick()
  return removal.value?.open(trigger)
}

async function change(url: string, body: Record<string, boolean>) {
  props.announce('')
  try {
    const response = await jsonRequest('PUT', url, body)
    if (response.redirected) return window.location.assign(response.url)
    const result = await response.json()
    props.announce(result.message ?? props.labels.failure)
    if (response.ok) router.reload()
  } catch (reason) {
    props.announce(failureText(reason, props.labels.failure!))
  }
}

defineExpose({
  add: (trigger: HTMLElement | null) => form.value?.open(trigger),
  edit: (edit: WishEdit, trigger: HTMLElement | null) => form.value?.open(trigger, edit),
  remove,
  favorite: ({ favoriteUrl, values }: WishEdit) =>
    change(favoriteUrl, { isFavorite: !values.isFavorite }),
  received: ({ receivedUrl }: WishEdit, isReceived: boolean) => change(receivedUrl, { isReceived }),
})
</script>

<template>
  <WishForm
    ref="form"
    :labels="labels"
    :wish-labels="wishLabels"
    :warning="warning"
    :images-url="imagesUrl"
    :preview-url="previewUrl"
    :store-url="storeUrl"
    :announce="announce"
  />
  <AdminAction
    v-if="removed"
    ref="removal"
    manual
    method="DELETE"
    :title="removed.removalTitle"
    :url="removed.url"
    :labels="labels"
    :submit-label="wishLabels.remove"
    :help="wishLabels.remove_help"
    :announce="announce"
  />
</template>

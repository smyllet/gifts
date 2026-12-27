<script setup lang="ts">
import { Link } from '@adonisjs/inertia/vue'
import { Head, router } from '@inertiajs/vue3'
import { ArrowLeft, Gift } from 'lucide-vue-next'
import { nextTick, ref } from 'vue'
import { Button } from '~/components/ui/button'
import Card from '~/components/ui/card.vue'
import { appShell } from '~/composables/app_shell'
import { failureText, jsonRequest } from '~/composables/json_request'
import AppLayout from '~/layouts/app_layout.vue'
import type { PageShell, PersonAppearance } from '~/types'

const props = defineProps<
  PageShell & {
    person: PersonAppearance
    back: { href: string; text: string }
    wishes: Array<{ id: string; title: string; image: string | null; checked: boolean }>
    targets: Array<{ id: string; name: string }>
    storeUrl: string
    labels: Record<string, string>
  }
>()
const chosen = ref(props.wishes.filter(({ checked }) => checked).map(({ id }) => id))
/** Empty for a new List. */
const target = ref(props.targets[0]?.id ?? '')
const busy = ref(false)
const error = ref('')
const alert = ref<HTMLElement>()

async function submit() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const body = { wishIds: chosen.value, listId: target.value || null }
    const response = await jsonRequest('POST', props.storeUrl, body)
    if (response.redirected) return window.location.assign(response.url)
    const result = await response.json()
    if (!response.ok) {
      error.value = result.message ?? result.errors?.[0]?.message ?? props.labels.failure
      return
    }
    router.visit(result.href, {
      onSuccess: async () => {
        router.flash('success', result.message)
        await nextTick()
        document.getElementById('main-content')?.focus()
      },
    })
  } catch (reason) {
    error.value = failureText(reason, props.labels.failure!)
  } finally {
    busy.value = false
    await nextTick()
    // A group of choices is refused as a whole: the message below them takes the focus.
    if (error.value) alert.value?.focus()
  }
}
</script>

<template>
  <Head :title="`${labels.copy_title} - ${brand}`" />
  <AppLayout :title="labels.copy_title!" title-in-content v-bind="appShell(props, 'lists')">
    <template #back>
      <Button as-child variant="ghost" class="page-back">
        <Link :href="back.href">
          <ArrowLeft aria-hidden="true" /><bdi>{{ back.text }}</bdi>
        </Link>
      </Button>
    </template>
    <Card>
      <form class="device-fields copy-form" @submit.prevent="submit">
        <h1 class="page-title">{{ labels.copy_title }}</h1>
        <fieldset v-if="wishes.length">
          <legend>{{ labels.wishes }}</legend>
          <label v-for="wish in wishes" :key="wish.id" class="admin-choice">
            <input v-model="chosen" type="checkbox" :value="wish.id" />
            <img v-if="wish.image" class="photo-dot" :src="wish.image" alt="" loading="lazy" />
            <Gift v-else aria-hidden="true" class="row-icon" />
            <bdi>{{ wish.title }}</bdi>
          </label>
        </fieldset>
        <p v-else>{{ labels.no_wishes }}</p>
        <fieldset v-if="wishes.length">
          <legend>{{ labels.copy_to }}</legend>
          <label v-for="list in targets" :key="list.id" class="admin-choice">
            <input v-model="target" type="radio" name="target" :value="list.id" />
            <bdi>{{ list.name }}</bdi>
          </label>
          <label class="admin-choice">
            <input v-model="target" type="radio" name="target" value="" />
            {{ labels.copy_new }}
          </label>
        </fieldset>
        <p class="device-status" role="status">{{ busy ? labels.busy : '' }}</p>
        <p ref="alert" class="device-status" role="alert" tabindex="-1">{{ error }}</p>
        <div v-if="wishes.length" class="device-actions panel-footer">
          <Button as-child variant="secondary">
            <Link :href="back.href">{{ labels.cancel }}</Link>
          </Button>
          <Button type="submit" :aria-busy="busy" :aria-disabled="busy">
            {{ busy ? labels.busy : labels.copy_submit }}
          </Button>
        </div>
      </form>
    </Card>
  </AppLayout>
</template>

<script setup lang="ts">
import { Link } from '@adonisjs/inertia/vue'
import { Head } from '@inertiajs/vue3'
import { ArrowLeft, Pencil, Trash2 } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import ActionMenu from '~/components/action_menu.vue'
import AdminAction from '~/components/admin_action.vue'
import PersonAvatar from '~/components/person_avatar.vue'
import { Button } from '~/components/ui/button'
import Card from '~/components/ui/card.vue'
import DropdownMenuItem from '~/components/ui/dropdown-menu/dropdown_menu_item.vue'
import Status from '~/components/ui/status.vue'
import { appShell } from '~/composables/app_shell'
import { useFlashStatus } from '~/composables/flash_status'
import AppLayout from '~/layouts/app_layout.vue'
import type { PageShell, PersonAppearance } from '~/types'

const props = defineProps<
  PageShell & {
    person: PersonAppearance
    name: string
    date: string
    countdown: string | null
    own: boolean
    manages: boolean
    owner: string
    sharing: string | null
    edit: {
      url: string
      occasionOn: string | null
      groups: Array<{ id: string; name: string }>
      selectedGroups: string[]
    } | null
    removal: { url: string; title: string } | null
    labels: Record<string, string>
  }
>()
const status = useFlashStatus()
const edition = ref<InstanceType<typeof AdminAction>>()
const deletion = ref<InstanceType<typeof AdminAction>>()
const back = computed(() =>
  props.manages
    ? { href: props.myListsUrl, label: props.myListsLabel }
    : { href: props.homeUrl, label: props.homeLabel }
)

function menuTrigger(id: string) {
  return document.getElementById(id)
}
</script>

<template>
  <Head :title="`${name} - ${brand}`" />
  <AppLayout
    class="wide-page list-page"
    :class="`avatar-${person.color}`"
    :title="name"
    v-bind="appShell(props, manages ? 'lists' : 'home')"
  >
    <template #back>
      <Button as-child variant="ghost" class="page-back">
        <Link :href="back.href"><ArrowLeft aria-hidden="true" />{{ back.label }}</Link>
      </Button>
    </template>
    <template #actions>
      <ActionMenu v-if="removal || edit" v-slot="{ triggerId }" :label="labels.actions!" framed>
        <DropdownMenuItem v-if="edit" @select="edition?.open(menuTrigger(triggerId))">
          <Pencil aria-hidden="true" />{{ labels.edit }}
        </DropdownMenuItem>
        <div v-if="edit" class="ui-menu-separator" role="separator" />
        <DropdownMenuItem destructive @select="deletion?.open(menuTrigger(triggerId))">
          <Trash2 aria-hidden="true" />{{ labels.delete }}
        </DropdownMenuItem>
      </ActionMenu>
    </template>
    <template #hero>
      <div class="list-hero">
        <PersonAvatar v-bind="person" />
        <div class="list-hero-text">
          <p v-if="!own" class="list-eyebrow">{{ owner }}</p>
          <h1 class="page-title">
            <bdi>{{ name }}</bdi>
          </h1>
          <p class="list-date-row">
            <span>{{ date }}</span>
            <span v-if="countdown" class="countdown">{{ countdown }}</span>
          </p>
          <p v-if="sharing" class="list-eyebrow">{{ sharing }}</p>
        </div>
      </div>
    </template>
    <div class="page-sections">
      <Status v-model="status" />
      <section class="list-group" aria-labelledby="wishes">
        <h2 id="wishes" :class="own ? 'sr-only' : 'group-title'">{{ labels.wishes }}</h2>
        <Card class="empty-card">{{ labels.no_wishes }}</Card>
      </section>
    </div>
    <AdminAction
      v-if="edit"
      ref="edition"
      v-bind="edit"
      manual
      field="list"
      method="PUT"
      :title="labels.edit!"
      :initial="name"
      :labels="labels"
      :submit-label="labels.save"
      :announce="(message) => (status = message)"
    />
    <AdminAction
      v-if="removal"
      ref="deletion"
      manual
      method="DELETE"
      :title="removal.title"
      :url="removal.url"
      :labels="labels"
      :submit-label="labels.delete_short"
      :help="labels.delete_help"
      :announce="(message) => (status = message)"
    />
  </AppLayout>
</template>

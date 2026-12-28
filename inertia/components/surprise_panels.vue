<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import AdminAction from '~/components/admin_action.vue'
import Panel from '~/components/panel.vue'
import PersonAvatar from '~/components/person_avatar.vue'
import WishFields from '~/components/wish_fields.vue'
import { useSendId } from '~/composables/send_id'
import { emptyFields, sentFields } from '~/composables/wish_fields'
import type {
  FieldError,
  SurpriseEdit,
  SurpriseRemoval,
  SurpriseSection,
  SurpriseValues,
} from '~/types'

/** The actions on the Surprises of a page: one form and one confirmation for all of them. */
const props = defineProps<{
  labels: Record<string, string>
  wishLabels: Record<string, string>
  surpriseLabels: Record<string, string>
  formHelp: string
  imagesUrl: string
  previewUrl: string
  propose?: SurpriseSection['propose']
  announce: (message: string) => void
}>()
const emit = defineEmits<{ proposed: [] }>()
const emptySurprise = (): SurpriseValues => ({ ...emptyFields(), title: '', note: '' })

const panel = ref<InstanceType<typeof Panel>>()
const removal = ref<InstanceType<typeof AdminAction>>()
const removed = ref<SurpriseRemoval>()
const url = ref<string>()
const typed = ref(emptySurprise())
const authorId = ref<string | null>(null)
const giving = ref(false)
const errors = ref<FieldError[]>([])
const sending = ref(0)
const opened = ref(0)
const creation = useSendId()

const authors = computed(() => (url.value ? [] : (props.propose?.authors ?? [])))
const author = computed(() => authors.value.find(({ id }) => id === authorId.value))
const authorError = computed(
  () => errors.value.find(({ field }) => field === 'authorId')?.message ?? ''
)

function reset(values = emptySurprise()) {
  typed.value = values
  giving.value = false
  errors.value = []
  creation.renew()
  // A new photo field: that of the previous opening stops its upload.
  opened.value++
}

function open(trigger: HTMLElement | null, edit?: SurpriseEdit) {
  url.value = edit?.url
  reset(edit && { ...edit.values })
  // Chosen alone when there is nothing to choose, never in advance.
  authorId.value = authors.value.length === 1 ? authors.value[0]!.id : null
  return panel.value?.open(trigger)
}

async function remove(chosen: SurpriseRemoval, trigger: HTMLElement | null) {
  removed.value = chosen
  await nextTick()
  return removal.value?.open(trigger)
}

function request() {
  const { title, note } = typed.value
  const body = { title, note: note.trim() || null, ...sentFields(typed.value) }
  return url.value
    ? { method: 'PUT' as const, url: url.value, body }
    : {
        method: 'POST' as const,
        url: props.propose!.url,
        body: creation.named({ ...body, authorId: authorId.value, giving: giving.value }),
      }
}

defineExpose({
  propose: (trigger: HTMLElement | null) => open(trigger),
  edit: (edit: SurpriseEdit, trigger: HTMLElement | null) => open(trigger, edit),
  remove,
})
</script>

<template>
  <Panel
    ref="panel"
    v-slot="{ busy }"
    :title="url ? surpriseLabels.edit! : surpriseLabels.propose!"
    :submit-label="url ? surpriseLabels.save! : surpriseLabels.submit!"
    :waiting="sending > 0 || (!url && !author)"
    :labels="labels"
    :announce="announce"
    :request="request"
    @refused="errors = $event"
    @saved="url || emit('proposed')"
    @close="reset()"
  >
    <p class="list-form-help">{{ formHelp }}</p>
    <WishFields
      :key="opened"
      v-model="typed"
      :wish-labels="wishLabels"
      :images-url="imagesUrl"
      :preview-url="previewUrl"
      :errors="errors"
      :busy="busy"
      @sending="sending += $event"
    />
    <fieldset
      v-if="authors.length > 1"
      :disabled="busy"
      :aria-describedby="authorError ? 'author-error' : undefined"
    >
      <legend>{{ surpriseLabels.who }}</legend>
      <p id="author-error" class="field-error" role="alert">{{ authorError }}</p>
      <label v-for="person in authors" :key="person.id" class="admin-choice">
        <input v-model="authorId" type="radio" name="author" :value="person.id" />
        <PersonAvatar :name="person.name" :color="person.color" :shape="person.shape" />
        <span class="choice-name">
          <bdi>{{ person.name }}</bdi>
        </span>
      </label>
    </fieldset>
    <template v-if="!url">
      <p v-if="authors.length === 1 && author?.proposes" class="list-form-help">
        {{ author.proposes }}
      </p>
      <label class="admin-choice">
        <input v-model="giving" type="checkbox" :disabled="busy" />
        <span class="choice-name">
          <span>{{ author?.giving ?? surpriseLabels.giving }}</span>
        </span>
      </label>
    </template>
  </Panel>
  <AdminAction
    v-if="removed"
    ref="removal"
    manual
    method="DELETE"
    :title="removed.title"
    :url="removed.url"
    :labels="labels"
    :submit-label="surpriseLabels.remove"
    :help="surpriseLabels.remove_help"
    secret
    :announce="announce"
  />
</template>

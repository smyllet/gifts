<script setup lang="ts">
import ListPill from '~/components/list_pill.vue'
import PersonAvatar from '~/components/person_avatar.vue'
import type { PersonLists } from '~/types'

defineProps<{ person: PersonLists; emptyNote?: string }>()
</script>

<template>
  <li
    class="person-tile"
    :class="[`avatar-${person.color}`, { 'is-empty': emptyNote && !person.lists.length }]"
  >
    <div class="person-head">
      <PersonAvatar :name="person.name" :color="person.color" :shape="person.shape" />
      <div class="person-head-text">
        <h3 class="person-name">
          <bdi>{{ person.name }}</bdi>
        </h3>
        <p v-if="emptyNote && !person.lists.length" class="person-empty-note">{{ emptyNote }}</p>
      </div>
    </div>
    <ListPill
      v-for="list in person.lists"
      :key="list.id"
      :list="list"
      :of="person.ofPerson"
      heading="h4"
    />
    <slot />
  </li>
</template>

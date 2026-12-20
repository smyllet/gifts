<script setup lang="ts">
import { avatarColors, avatarShapes, type AvatarColor, type AvatarShape } from '~/avatar_palette'
import PersonAvatar from '~/components/person_avatar.vue'
import type { AvatarLabels } from '~/types'

defineProps<{ labels: AvatarLabels; disabled: boolean }>()
const color = defineModel<AvatarColor>('color', { required: true })
const shape = defineModel<AvatarShape>('shape', { required: true })
</script>

<template>
  <fieldset :disabled="disabled">
    <legend>{{ labels.color }}</legend>
    <div class="avatar-options">
      <label
        v-for="option in avatarColors"
        :key="option"
        class="avatar-option"
        :title="labels.colors[option]"
      >
        <input v-model="color" class="sr-only" type="radio" name="color" :value="option" />
        <span class="avatar-swatch" :class="`avatar-${option}`" aria-hidden="true"></span>
        <span class="sr-only">{{ labels.colors[option] }}</span>
      </label>
    </div>
  </fieldset>
  <fieldset :disabled="disabled">
    <legend>{{ labels.shape }}</legend>
    <div class="avatar-options">
      <label
        v-for="option in avatarShapes"
        :key="option"
        class="avatar-option"
        :title="labels.shapes[option]"
      >
        <input v-model="shape" class="sr-only" type="radio" name="shape" :value="option" />
        <PersonAvatar :shape="option" />
        <span class="sr-only">{{ labels.shapes[option] }}</span>
      </label>
    </div>
  </fieldset>
</template>

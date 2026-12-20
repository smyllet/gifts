<script setup lang="ts">
import { computed } from 'vue'
import type { AvatarColor, AvatarShape } from '~/avatar_palette'

const props = defineProps<{ name?: string; color?: AvatarColor; shape: AvatarShape }>()
const initial = computed(() => {
  const segments = new Intl.Segmenter('fr', { granularity: 'grapheme' }).segment(
    props.name?.trim() ?? ''
  )
  return segments[Symbol.iterator]().next().value?.segment.toLocaleUpperCase('fr')
})
</script>

<template>
  <svg
    class="person-avatar"
    :class="[color && `avatar-${color}`, `avatar-${shape}`]"
    viewBox="0 0 64 64"
    aria-hidden="true"
  >
    <g v-if="shape === 'clover'" fill="currentColor">
      <path
        d="M32 6c9 0 13 6 13 13 7 0 13 4 13 13s-6 13-13 13c0 7-4 13-13 13s-13-6-13-13C12 45 6 41 6 32s6-13 13-13C19 12 23 6 32 6Z"
      />
    </g>
    <g v-else-if="shape === 'square'" fill="currentColor">
      <rect x="6" y="6" width="52" height="52" rx="18" />
    </g>
    <g v-else-if="shape === 'arch'" fill="currentColor">
      <path
        d="M32 6C17.6 6 8 15.6 8 30v14c0 7.7 6.3 14 14 14h20c7.7 0 14-6.3 14-14V30C56 15.6 46.4 6 32 6Z"
      />
    </g>
    <g v-else-if="shape === 'medallion'" fill="currentColor">
      <path
        d="M32 4c4.3 0 6.8 3.2 10.6 4.7 3.8 1.6 7.8.5 10.8 3.5s1.9 7 3.5 10.8C58.4 26.8 60 28.7 60 32s-1.6 5.2-3.1 9c-1.6 3.8-.5 7.8-3.5 10.8s-7 1.9-10.8 3.5C38.8 56.8 36.3 60 32 60s-6.8-3.2-10.6-4.7c-3.8-1.6-7.8-.5-10.8-3.5s-1.9-7-3.5-10.8C5.6 37.2 4 35.3 4 32s1.6-5.2 3.1-9c1.6-3.8.5-7.8 3.5-10.8s7-1.9 10.8-3.5C25.2 7.2 27.7 4 32 4Z"
      />
    </g>
    <g v-else-if="shape === 'flower'" fill="currentColor">
      <circle cx="32" cy="18" r="13" />
      <circle cx="44.1" cy="25" r="13" />
      <circle cx="44.1" cy="39" r="13" />
      <circle cx="32" cy="46" r="13" />
      <circle cx="19.9" cy="39" r="13" />
      <circle cx="19.9" cy="25" r="13" />
      <circle cx="32" cy="32" r="18" />
    </g>
    <g v-else-if="shape === 'circle'" fill="currentColor"><circle cx="32" cy="32" r="27" /></g>
    <g v-else-if="shape === 'diamond'" fill="currentColor">
      <rect x="12" y="12" width="40" height="40" rx="13" transform="rotate(45 32 32)" />
    </g>
    <g v-else-if="shape === 'hexagon'" fill="currentColor">
      <path
        stroke="currentColor"
        stroke-width="12"
        stroke-linejoin="round"
        d="M32 11 50 21.5v21L32 53 14 42.5v-21Z"
      />
    </g>
    <g v-else-if="shape === 'pill'" fill="currentColor">
      <rect x="10" y="5" width="44" height="54" rx="22" />
    </g>
    <g v-else-if="shape === 'pentagon'" fill="currentColor">
      <path
        stroke="currentColor"
        stroke-width="12"
        stroke-linejoin="round"
        d="M32 11 53 26 45 51H19L11 26Z"
      />
    </g>
    <g v-else-if="shape === 'capsule'" fill="currentColor">
      <rect x="4" y="11" width="56" height="42" rx="21" />
    </g>
    <g v-else-if="shape === 'shield'" fill="currentColor">
      <path d="M14 7h36c4 0 7 3 7 7v17c0 13-10 22-25 28C17 53 7 44 7 31V14c0-4 3-7 7-7Z" />
    </g>
    <text v-if="initial" x="32" y="34" text-anchor="middle" dominant-baseline="central">
      {{ initial }}
    </text>
  </svg>
</template>

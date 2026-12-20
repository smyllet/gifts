<script setup lang="ts">
defineProps<{ label: string }>()
</script>

<template>
  <div class="invite-art">
    <svg viewBox="0 0 350 220" role="img" :aria-label="label">
      <rect width="350" height="220" fill="#D6F5EA" />
      <path d="M0 170h350v50H0z" fill="#9AE5CC" />
      <ellipse cx="175" cy="188" rx="92" ry="12" fill="#77CDB1" />
      <!-- Confettis doux -->
      <circle cx="58" cy="56" r="7" fill="#FDE07A" />
      <circle cx="294" cy="48" r="8" fill="#F7B5CE" />
      <rect
        x="282"
        y="106"
        width="12"
        height="12"
        rx="4"
        transform="rotate(24 288 112)"
        fill="#A7D8FF"
      />
      <rect
        x="46"
        y="116"
        width="12"
        height="12"
        rx="4"
        transform="rotate(-18 52 122)"
        fill="#C7BCFF"
      />
      <!-- Boîte -->
      <rect x="100" y="92" width="150" height="94" rx="14" fill="#1D4ED8" />
      <path d="M216 92h20a14 14 0 0 1 14 14v66a14 14 0 0 1-14 14h-20z" fill="#1E3A8A" />
      <!-- Couvercle -->
      <rect x="90" y="68" width="170" height="32" rx="10" fill="#3B6BE8" />
      <path d="M222 68h28a10 10 0 0 1 10 10v12a10 10 0 0 1-10 10h-28z" fill="#1D4ED8" />
      <!-- Ruban -->
      <rect x="162" y="68" width="26" height="118" fill="#FDE07A" />
      <path d="M175 68c-15-34-54-44-60-24-5 18 30 24 60 24Z" fill="#F7B5CE" />
      <path d="M175 68c15-34 54-44 60-24 5 18-30 24-60 24Z" fill="#F7B5CE" />
      <path
        d="M175 68c-16-16-38-22-43-15-3 7 18 14 43 15Zm0 0c16-16 38-22 43-15 3 7-18 14-43 15Z"
        fill="#E08AAB"
      />
      <circle cx="175" cy="68" r="11" fill="#FDE07A" />
    </svg>
  </div>
</template>

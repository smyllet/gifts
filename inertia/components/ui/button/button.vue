<script setup lang="ts">
import type { PrimitiveProps } from 'reka-ui'
import type { ButtonVariants } from '.'
import { Primitive } from 'reka-ui'
import { buttonVariants } from '.'

interface Props extends PrimitiveProps {
  variant?: ButtonVariants['variant']
  size?: ButtonVariants['size']
}

withDefaults(defineProps<Props>(), {
  as: 'button',
  variant: 'default',
  size: 'default',
})
</script>

<template>
  <Primitive
    data-slot="button"
    :data-variant="variant"
    :data-size="size"
    :as="as"
    :as-child="asChild"
    :class="buttonVariants({ variant, size })"
  >
    <slot />
  </Primitive>
</template>

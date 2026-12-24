import { watch, type Ref } from 'vue'
import type { GiftSecrets, NeutralView } from '~/types'

/**
 * What a page says of a Reservation goes with its Secrets: the neutral view can open, from another
 * tab, between an action and its message or the page that follows. Only its own refusal stays.
 */
export function useGiftStatus(
  status: Ref<string>,
  props: Readonly<{ secrets: GiftSecrets | null; neutral: NeutralView | null }>
) {
  const allows = (message: string) => props.secrets || message === props.neutral?.refused
  watch(
    () => props.secrets,
    () => {
      if (!allows(status.value)) status.value = ''
    },
    { flush: 'sync' }
  )
  return (message: string) => {
    if (allows(message)) status.value = message
  }
}

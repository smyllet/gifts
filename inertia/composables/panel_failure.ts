import type { InjectionKey, Ref } from 'vue'

/** What a panel shares with its photo fields. */
export interface PanelFailure {
  /** The last failure, and whose it is: a panel says one thing at a time. */
  failure: Ref<{ of: string; text: string } | null>
  /** Each photo field sends again the photo the network cut; `false` if it still cannot leave. */
  photos: Set<() => Promise<boolean>>
}

export const panelFailure: InjectionKey<PanelFailure> = Symbol('panelFailure')
